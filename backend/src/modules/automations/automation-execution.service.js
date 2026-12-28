import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { normalizeEmail } from '../contacts/contacts.schemas';
import { SuppressionService } from '../campaigns/suppression.service';
import { SegmentsService } from '../segments/segments.service';
import { buildSegmentWhereSql } from '../segments/segment-query-builder.util';
import { validateAndResolveFilterConfig } from '../segments/segments.schemas';
import { QueueService } from '../../queues/queue.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';
import {
  ALLOWED_CONTACT_UPDATE_FIELDS,
  computeWaitDelayMs,
} from './automations.constants';
import {
  evaluateConditionGroup,
  evaluateEmailEligibility,
} from './automation-condition.util';

const ALLOWED_UPDATE_SET = new Set(ALLOWED_CONTACT_UPDATE_FIELDS);

function sanitizeBullJobId(raw) {
  return String(raw).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
}

@Injectable()
@Dependencies(PrismaService, QueueService, SuppressionService, SegmentsService, ConfigService)
export class AutomationExecutionService {
  constructor(prismaService, queueService, suppressionService, segmentsService, configService) {
    this.prisma = prismaService;
    this.queue = queueService;
    this.suppression = suppressionService;
    this.segments = segmentsService;
    this.configService = configService;
    this.logger = new Logger(AutomationExecutionService.name);
  }

  async enqueueExecutionStep({ organizationId, executionId, workflowId, nodeKey, delayMs = 0, attemptTag = '' }) {
    const payload = {
      organizationId,
      executionId,
      workflowId,
      nodeKey,
    };
    const jobId = sanitizeBullJobId(
      attemptTag ? `auto_${executionId}_${nodeKey}_${attemptTag}` : `auto_${executionId}_${nodeKey}`,
    );
    const options = {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    };
    if (delayMs > 0) {
      options.delay = delayMs;
    }
    try {
      await this.queue.enqueueJob(QUEUE_NAMES.AUTOMATION_EXECUTION, 'execute-node', payload, options);
      return { queued: true, jobId, delayMs };
    } catch (err) {
      this.logger.warn(`Failed to enqueue automation step job=${jobId}: ${err?.message?.slice(0, 80)}`);
      return { queued: false, jobId, error: err?.message || 'queue_unavailable' };
    }
  }

  async _loadContactEligibility(organizationId, contact) {
    const normalized = normalizeEmail(contact.email);
    const [verification, suppression] = await Promise.all([
      normalized
        ? this.prisma.emailVerification.findUnique({
            where: {
              organizationId_normalizedEmail: {
                organizationId,
                normalizedEmail: normalized,
              },
            },
            select: {
              id: true,
              status: true,
              subStatus: true,
              expiresAt: true,
            },
          })
        : Promise.resolve(null),
      this.suppression.isSuppressed(organizationId, contact.email),
    ]);

    return { verification, suppression };
  }

  async _loadConditionContext(organizationId, contact, rules = []) {
    const needLists = rules.some((r) => r.field === 'listMembership');
    const needTags = rules.some((r) => r.field === 'tagMembership');
    const segmentIds = Array.from(
      new Set(
        rules
          .filter((r) => r.field === 'segmentMembership' && typeof r.value === 'string' && r.value.trim())
          .map((r) => r.value.trim()),
      ),
    );
    const needEligibility = rules.some(
      (r) => r.field === 'verificationEligible' || r.field === 'emailSuppressed',
    );

    const [listRows, tagRows, eligBundle] = await Promise.all([
      needLists
        ? this.prisma.contactListMember.findMany({
            where: {
              organizationId,
              contactId: contact.id,
              contactList: { deletedAt: null },
            },
            select: { contactListId: true },
          })
        : Promise.resolve([]),
      needTags
        ? this.prisma.contactTag.findMany({
            where: { organizationId, contactId: contact.id },
            select: { tagId: true },
          })
        : Promise.resolve([]),
      needEligibility
        ? this._loadContactEligibility(organizationId, contact)
        : Promise.resolve({ verification: null, suppression: null }),
    ]);

    const segmentMatches = new Map();
    if (segmentIds.length > 0) {
      const customFieldDefs = await this.segments._getOrgCustomFieldDefs(organizationId);
      for (const segId of segmentIds) {
        const segment = await this.prisma.segment.findFirst({
          where: { id: segId, organizationId, deletedAt: null },
          select: { id: true, matchType: true, filterConfig: true },
        });
        if (!segment) {
          segmentMatches.set(segId, false);
          continue;
        }
        try {
          const resolved = validateAndResolveFilterConfig(
            segment.filterConfig,
            customFieldDefs,
            segment.matchType,
          );
          const whereSql = buildSegmentWhereSql(organizationId, resolved);
          const rows = await this.prisma.$queryRaw(
            Prisma.sql`SELECT c.id FROM contacts c WHERE (${whereSql}) AND c.id = ${contact.id} LIMIT 1`,
          );
          segmentMatches.set(segId, Array.isArray(rows) && rows.length > 0);
        } catch {
          segmentMatches.set(segId, false);
        }
      }
    }

    const eligibility = needEligibility
      ? evaluateEmailEligibility({
          contact,
          verification: eligBundle.verification,
          suppression: eligBundle.suppression,
          includeCatchAll: true,
        })
      : { eligible: false };

    return {
      contact,
      listIds: new Set(listRows.map((r) => r.contactListId)),
      tagIds: new Set(tagRows.map((r) => r.tagId)),
      segmentMatches,
      eligibility,
      isSuppressed: Boolean(eligBundle.suppression),
    };
  }

  /**
   * Executes a single automation node idempotently.
   * Safe for BullMQ retries, server restarts, pause, and cancel states.
   */
  async processExecutionNode({ organizationId, executionId, workflowId, nodeKey }, options = {}) {
    if (!organizationId || !executionId || !workflowId || !nodeKey) {
      return { skipped: true, reason: 'MISSING_IDENTIFIERS' };
    }

    const execution = await this.prisma.automationExecution.findFirst({
      where: {
        id: executionId,
        organizationId,
        workflowId,
      },
      include: {
        workflow: {
          include: {
            nodes: true,
          },
        },
        contact: true,
      },
    });

    if (!execution) {
      return { skipped: true, reason: 'EXECUTION_NOT_FOUND' };
    }

    if (['COMPLETED', 'CANCELLED', 'PAUSED', 'FAILED'].includes(execution.status)) {
      return { skipped: true, reason: `EXECUTION_${execution.status}` };
    }

    const workflow = execution.workflow;
    if (!workflow || workflow.deletedAt || workflow.status !== 'ACTIVE') {
      if (workflow?.status === 'CANCELLED' || workflow?.deletedAt) {
        await this.prisma.automationExecution.update({
          where: { id: execution.id },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
      } else if (workflow?.status === 'PAUSED') {
        await this.prisma.automationExecution.update({
          where: { id: execution.id },
          data: { status: 'PAUSED' },
        });
      }
      return { skipped: true, reason: `WORKFLOW_${workflow?.status || 'MISSING'}` };
    }

    if (!execution.contact || execution.contact.deletedAt) {
      await this.prisma.automationExecution.update({
        where: { id: execution.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          errorCode: 'CONTACT_DELETED',
          errorMessage: 'Target contact was deleted before execution completed.',
        },
      });
      return { skipped: true, reason: 'CONTACT_DELETED' };
    }

    if (execution.stepCount >= workflow.maxStepsPerExecution) {
      const runInTx =
        typeof this.prisma.$transaction === 'function'
          ? (fn) => this.prisma.$transaction(fn)
          : (fn) => fn(this.prisma);

      await runInTx(async (tx) => {
        await tx.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            errorCode: 'STEP_LIMIT_EXCEEDED',
            errorMessage: `Execution reached maximum step limit (${workflow.maxStepsPerExecution}).`,
          },
        });
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'automation.failed',
          eventKey: `automation.failed:${execution.id}:STEP_LIMIT_EXCEEDED`,
          data: {
            workflowId: workflow.id,
            executionId: execution.id,
            nodeKey: execution.currentNodeKey || nodeKey,
            errorCode: 'STEP_LIMIT_EXCEEDED',
          },
        });
      });
      return { skipped: true, reason: 'STEP_LIMIT_EXCEEDED' };
    }

    const node = workflow.nodes.find((n) => n.nodeKey === nodeKey);
    if (!node) {
      const runInTx =
        typeof this.prisma.$transaction === 'function'
          ? (fn) => this.prisma.$transaction(fn)
          : (fn) => fn(this.prisma);

      await runInTx(async (tx) => {
        await tx.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            errorCode: 'NODE_NOT_FOUND',
            errorMessage: `Node "${nodeKey}" no longer exists in workflow.`,
          },
        });
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'automation.failed',
          eventKey: `automation.failed:${execution.id}:NODE_NOT_FOUND`,
          data: {
            workflowId: workflow.id,
            executionId: execution.id,
            nodeKey,
            errorCode: 'NODE_NOT_FOUND',
          },
        });
      });
      return { skipped: true, reason: 'NODE_NOT_FOUND' };
    }

    // Idempotency guard: if this exact execution+node already completed/skipped, do NOT re-run side effects.
    const idempotencyKey = `${execution.id}:${node.nodeKey}`;
    const existingStep = await this.prisma.automationExecutionStep.findUnique({
      where: { idempotencyKey },
    });

    if (existingStep && (existingStep.status === 'COMPLETED' || existingStep.status === 'SKIPPED')) {
      return {
        skipped: true,
        reason: 'ALREADY_EXECUTED',
        stepId: existingStep.id,
        status: existingStep.status,
      };
    }

    const now = new Date();
    const step = existingStep
      ? await this.prisma.automationExecutionStep.update({
          where: { id: existingStep.id },
          data: {
            status: 'RUNNING',
            attemptCount: { increment: 1 },
            startedAt: existingStep.startedAt || now,
            errorMessage: null,
          },
        })
      : await this.prisma.automationExecutionStep.create({
          data: {
            organizationId,
            executionId: execution.id,
            nodeId: node.id,
            nodeKey: node.nodeKey,
            nodeType: node.nodeType,
            subType: node.subType,
            status: 'RUNNING',
            attemptCount: 1,
            idempotencyKey,
            inputSummary: {
              nodeLabel: node.label,
              contactEmail: execution.contact.email,
            },
            startedAt: now,
          },
        });

    await this.prisma.automationExecution.update({
      where: { id: execution.id },
      data: {
        status: 'RUNNING',
        currentNodeKey: node.nodeKey,
        startedAt: execution.startedAt || now,
        scheduledFor: null,
      },
    });

    let stepStatus = 'COMPLETED';
    let outputSummary = {};
    let nextNodeKey = node.nextNodeKey || null;
    let delayMs = 0;

    try {
      const cfg = node.config && typeof node.config === 'object' ? node.config : {};

      if (node.nodeType === 'TRIGGER') {
        outputSummary = {
          outcome: 'TRIGGER_ACCEPTED',
          triggerType: node.subType,
        };
      } else if (node.nodeType === 'WAIT') {
        delayMs = computeWaitDelayMs(cfg.duration, cfg.unit);
        const resumeAt = new Date(Date.now() + delayMs);
        outputSummary = {
          outcome: 'WAITING_SCHEDULED',
          duration: cfg.duration,
          unit: cfg.unit,
          delayMs,
          resumeAt: resumeAt.toISOString(),
          nextNodeKey: node.nextNodeKey || null,
        };

        await this.prisma.automationExecutionStep.update({
          where: { id: step.id },
          data: {
            status: 'COMPLETED',
            outputSummary,
            completedAt: new Date(),
          },
        });

        if (node.nextNodeKey) {
          await this.prisma.automationExecution.update({
            where: { id: execution.id },
            data: {
              status: 'WAITING',
              currentNodeKey: node.nextNodeKey,
              stepCount: { increment: 1 },
              scheduledFor: resumeAt,
            },
          });

          if (!options.skipEnqueue) {
            await this.enqueueExecutionStep({
              organizationId,
              executionId: execution.id,
              workflowId: workflow.id,
              nodeKey: node.nextNodeKey,
              delayMs,
            });
          }
          return {
            status: 'WAITING',
            stepId: step.id,
            nextNodeKey: node.nextNodeKey,
            delayMs,
            resumeAt: resumeAt.toISOString(),
          };
        }

        await this.prisma.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'COMPLETED',
            currentNodeKey: node.nodeKey,
            stepCount: { increment: 1 },
            completedAt: new Date(),
          },
        });
        return { status: 'COMPLETED', stepId: step.id, nextNodeKey: null };
      } else if (node.nodeType === 'CONDITION') {
        const rules = Array.isArray(cfg.rules) ? cfg.rules : [];
        const context = await this._loadConditionContext(organizationId, execution.contact, rules);
        const result = evaluateConditionGroup(cfg, context);
        nextNodeKey = result.matched ? node.trueNodeKey || null : node.falseNodeKey || null;
        outputSummary = {
          outcome: result.matched ? 'BRANCH_TRUE' : 'BRANCH_FALSE',
          matchType: result.matchType,
          matched: result.matched,
          ruleResults: result.results,
          nextNodeKey,
        };
      } else if (node.nodeType === 'ACTION') {
        const actionResult = await this._executeActionNode({
          organizationId,
          contact: execution.contact,
          subType: node.subType,
          config: cfg,
          workflowId: workflow.id,
          executionId: execution.id,
        });
        stepStatus = actionResult.stepStatus;
        outputSummary = actionResult.outputSummary;
      }

      await this.prisma.automationExecutionStep.update({
        where: { id: step.id },
        data: {
          status: stepStatus,
          outputSummary,
          completedAt: new Date(),
        },
      });

      if (nextNodeKey) {
        await this.prisma.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'RUNNING',
            currentNodeKey: nextNodeKey,
            stepCount: { increment: 1 },
            errorCode: null,
            errorMessage: null,
          },
        });

        if (!options.skipEnqueue) {
          await this.enqueueExecutionStep({
            organizationId,
            executionId: execution.id,
            workflowId: workflow.id,
            nodeKey: nextNodeKey,
          });
        }
        return {
          status: 'RUNNING',
          stepId: step.id,
          stepStatus,
          outputSummary,
          nextNodeKey,
        };
      }

      const runInTx =
        typeof this.prisma.$transaction === 'function'
          ? (fn) => this.prisma.$transaction(fn)
          : (fn) => fn(this.prisma);

      await runInTx(async (tx) => {
        await tx.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'COMPLETED',
            currentNodeKey: node.nodeKey,
            stepCount: { increment: 1 },
            completedAt: new Date(),
            errorCode: null,
            errorMessage: null,
          },
        });

        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'automation.completed',
          eventKey: `automation.completed:${execution.id}`,
          data: {
            workflowId: workflow.id,
            executionId: execution.id,
            contactId: execution.contact?.id || null,
          },
        });
      });

      return {
        status: 'COMPLETED',
        stepId: step.id,
        stepStatus,
        outputSummary,
        nextNodeKey: null,
      };
    } catch (err) {
      const safeMessage = err?.message ? String(err.message).slice(0, 480) : 'Execution step failed.';
      await this.prisma.automationExecutionStep.update({
        where: { id: step.id },
        data: {
          status: 'FAILED',
          errorMessage: safeMessage,
          completedAt: new Date(),
        },
      });
      const runInTx =
        typeof this.prisma.$transaction === 'function'
          ? (fn) => this.prisma.$transaction(fn)
          : (fn) => fn(this.prisma);

      await runInTx(async (tx) => {
        await tx.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            currentNodeKey: node.nodeKey,
            stepCount: { increment: 1 },
            errorCode: err?.code || 'STEP_EXECUTION_ERROR',
            errorMessage: safeMessage,
          },
        });
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'automation.failed',
          eventKey: `automation.failed:${execution.id}:${node.nodeKey}`,
          data: {
            workflowId: workflow.id,
            executionId: execution.id,
            nodeKey: node.nodeKey,
            errorCode: err?.code || 'STEP_EXECUTION_ERROR',
          },
        });
      });
      return {
        status: 'FAILED',
        stepId: step.id,
        errorMessage: safeMessage,
      };
    }
  }

  async _executeActionNode({ organizationId, contact, subType, config, workflowId, executionId }) {
    if (subType === 'ADD_TAG') {
      const tag = await this.prisma.tag.findFirst({
        where: { id: config.tagId, organizationId },
        select: { id: true, name: true },
      });
      if (!tag) {
        const err = new Error('Target tag not found in this organization.');
        err.code = 'TAG_NOT_FOUND';
        throw err;
      }
      await this.prisma.contactTag.createMany({
        data: [{ organizationId, contactId: contact.id, tagId: tag.id }],
        skipDuplicates: true,
      });
      return {
        stepStatus: 'COMPLETED',
        outputSummary: { outcome: 'TAG_ADDED', tagId: tag.id, tagName: tag.name },
      };
    }

    if (subType === 'REMOVE_TAG') {
      const tag = await this.prisma.tag.findFirst({
        where: { id: config.tagId, organizationId },
        select: { id: true, name: true },
      });
      if (!tag) {
        return {
          stepStatus: 'SKIPPED',
          outputSummary: { outcome: 'TAG_NOT_FOUND_SKIPPED', tagId: config.tagId },
        };
      }
      const deleted = await this.prisma.contactTag.deleteMany({
        where: { organizationId, contactId: contact.id, tagId: tag.id },
      });
      return {
        stepStatus: 'COMPLETED',
        outputSummary: {
          outcome: deleted.count > 0 ? 'TAG_REMOVED' : 'TAG_ABSENT',
          tagId: tag.id,
          tagName: tag.name,
        },
      };
    }

    if (subType === 'UPDATE_CONTACT') {
      const data = {};
      if (config.field) {
        if (!ALLOWED_UPDATE_SET.has(config.field)) {
          const err = new Error(`Field "${config.field}" cannot be modified by automations.`);
          err.code = 'DISALLOWED_CONTACT_FIELD';
          throw err;
        }
        data[config.field] = config.value === undefined ? null : String(config.value);
      } else if (config.customFieldKey) {
        const def = await this.prisma.customFieldDefinition.findFirst({
          where: { organizationId, key: config.customFieldKey },
          select: { id: true, key: true },
        });
        if (!def) {
          const err = new Error(`Custom field "${config.customFieldKey}" not found.`);
          err.code = 'CUSTOM_FIELD_NOT_FOUND';
          throw err;
        }
        const existingCustom =
          contact.customFields && typeof contact.customFields === 'object'
            ? { ...contact.customFields }
            : {};
        existingCustom[def.key] = config.value === undefined ? null : config.value;
        data.customFields = existingCustom;
      } else {
        const err = new Error('Update contact action requires field or customFieldKey.');
        err.code = 'INVALID_UPDATE_CONFIG';
        throw err;
      }

      await this.prisma.contact.update({
        where: { id: contact.id },
        data,
      });

      return {
        stepStatus: 'COMPLETED',
        outputSummary: {
          outcome: 'CONTACT_UPDATED',
          field: config.field || `customFields.${config.customFieldKey}`,
        },
      };
    }

    if (subType === 'SEND_EMAIL') {
      // Mandatory server-side compliance gate before ANY email action
      const includeCatchAll = config.includeCatchAll !== false;
      const { verification, suppression } = await this._loadContactEligibility(organizationId, contact);
      const eligibility = evaluateEmailEligibility({
        contact,
        verification,
        suppression,
        includeCatchAll,
      });

      if (!eligibility.eligible) {
        return {
          stepStatus: 'SKIPPED',
          outputSummary: {
            outcome: 'EMAIL_BLOCKED_INELIGIBLE',
            reasonCode: eligibility.reasonCode,
            message: eligibility.message,
            warnings: eligibility.warnings,
            sent: false,
          },
        };
      }

      // Check referenced template / campaign ownership
      let templateName = null;
      let campaignName = null;
      if (config.templateId) {
        const tpl = await this.prisma.emailTemplate.findFirst({
          where: { id: config.templateId, organizationId, deletedAt: null },
          select: { id: true, name: true },
        });
        if (!tpl) {
          const err = new Error('Email template not found in this organization.');
          err.code = 'TEMPLATE_NOT_FOUND';
          throw err;
        }
        templateName = tpl.name;
      }
      if (config.campaignId) {
        const camp = await this.prisma.campaign.findFirst({
          where: { id: config.campaignId, organizationId, deletedAt: null },
          select: { id: true, name: true },
        });
        if (!camp) {
          const err = new Error('Campaign not found in this organization.');
          err.code = 'CAMPAIGN_NOT_FOUND';
          throw err;
        }
        campaignName = camp.name;
      }

      const smtpEnabled = Boolean(this.configService.get('campaignSending.smtpEnabled'));
      if (!smtpEnabled) {
        // Explicit non-sending result while SMTP_ENABLED=false — NEVER mark SENT!
        return {
          stepStatus: 'SKIPPED',
          outputSummary: {
            outcome: 'SMTP_DISABLED_NOT_SENT',
            sent: false,
            verificationStatus: eligibility.verificationStatus,
            warnings: eligibility.warnings,
            templateId: config.templateId || null,
            templateName,
            campaignId: config.campaignId || null,
            campaignName,
            message:
              'Contact passed all consent, suppression, and verification checks, but email sending is disabled (SMTP_ENABLED=false). No email was sent.',
          },
        };
      }

      // Even when SMTP is eventually enabled in production, hand off to explicit queued campaign pipeline
      // (do not bypass campaign sending engine directly here).
      return {
        stepStatus: 'SKIPPED',
        outputSummary: {
          outcome: 'AUTOMATION_SEND_REQUIRES_CAMPAIGN_ENGINE',
          sent: false,
          workflowId,
          executionId,
          verificationStatus: eligibility.verificationStatus,
          warnings: eligibility.warnings,
          templateId: config.templateId || null,
          campaignId: config.campaignId || null,
          message: 'Direct automation SMTP send is staged for campaign engine handoff.',
        },
      };
    }

    const err = new Error(`Unsupported action subtype "${subType}".`);
    err.code = 'UNSUPPORTED_ACTION';
    throw err;
  }
}
