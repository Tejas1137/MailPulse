import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  ACTION_METADATA,
  ALLOWED_CONTACT_UPDATE_FIELDS,
  CONDITION_FIELDS,
  CONDITION_OPERATORS,
  TRIGGER_METADATA,
  WAIT_UNITS,
} from './automations.constants';
import { registerAutomationTriggerHandler } from './automation-events.bus';
import { AutomationExecutionService } from './automation-execution.service';
import { validateWorkflowGraph } from './automation-validator.util';

const WORKFLOW_SUMMARY_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  description: true,
  status: true,
  version: true,
  triggerType: true,
  triggerConfig: true,
  entryNodeKey: true,
  maxStepsPerExecution: true,
  publishedAt: true,
  pausedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      nodes: true,
      executions: true,
    },
  },
});

@Injectable()
@Dependencies(PrismaService, AutomationExecutionService)
export class AutomationsService {
  constructor(prismaService, executionService) {
    this.prisma = prismaService;
    this.executionService = executionService;
    this.logger = new Logger(AutomationsService.name);
    this._unregisterBus = null;
  }

  onModuleInit() {
    this._unregisterBus = registerAutomationTriggerHandler((event) =>
      this.handleDomainTrigger(event),
    );
  }

  onModuleDestroy() {
    if (this._unregisterBus) {
      this._unregisterBus();
      this._unregisterBus = null;
    }
  }

  async getMetadata(organizationId) {
    const [lists, tags, segments, templates, campaigns, customFields, forms] = await Promise.all([
      this.prisma.contactList.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.tag.findMany({
        where: { organizationId },
        select: { id: true, name: true, color: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.segment.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.emailTemplate.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true, subject: true, status: true },
        orderBy: [{ updatedAt: 'desc' }],
        take: 100,
      }),
      this.prisma.campaign.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true, subject: true, status: true },
        orderBy: [{ updatedAt: 'desc' }],
        take: 100,
      }),
      this.prisma.customFieldDefinition.findMany({
        where: { organizationId },
        select: { id: true, key: true, name: true, fieldType: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.signupForm.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true, publicSlug: true, status: true },
        orderBy: [{ updatedAt: 'desc' }],
      }),
    ]);

    return {
      triggers: TRIGGER_METADATA,
      actions: ACTION_METADATA,
      waitUnits: WAIT_UNITS,
      contactUpdateFields: ALLOWED_CONTACT_UPDATE_FIELDS,
      conditionFields: CONDITION_FIELDS,
      conditionOperators: CONDITION_OPERATORS,
      resources: {
        lists,
        tags,
        segments,
        templates,
        campaigns,
        customFields,
        forms,
      },
    };
  }

  async getSummary(organizationId) {
    const [wfGroups, execGroups] = await Promise.all([
      this.prisma.automationWorkflow.groupBy({
        by: ['status'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.automationExecution.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: { _all: true },
      }),
    ]);

    const wfByStatus = Object.fromEntries(wfGroups.map((g) => [g.status, g._count._all]));
    const execByStatus = Object.fromEntries(execGroups.map((g) => [g.status, g._count._all]));

    const totalWorkflows = Object.values(wfByStatus).reduce((sum, n) => sum + n, 0);
    const totalExecutions = Object.values(execByStatus).reduce((sum, n) => sum + n, 0);

    return {
      workflows: {
        total: totalWorkflows,
        draft: wfByStatus.DRAFT || 0,
        ready: wfByStatus.READY || 0,
        active: wfByStatus.ACTIVE || 0,
        paused: wfByStatus.PAUSED || 0,
        cancelled: wfByStatus.CANCELLED || 0,
      },
      executions: {
        total: totalExecutions,
        pending: execByStatus.PENDING || 0,
        running: (execByStatus.RUNNING || 0) + (execByStatus.PENDING || 0),
        waiting: execByStatus.WAITING || 0,
        completed: execByStatus.COMPLETED || 0,
        failed: execByStatus.FAILED || 0,
        paused: execByStatus.PAUSED || 0,
        cancelled: execByStatus.CANCELLED || 0,
      },
    };
  }

  async _verifyReferencedEntities(organizationId, triggerConfig, nodes = []) {
    const errors = [];
    const listIds = new Set();
    const tagIds = new Set();
    const formIds = new Set();
    const segmentIds = new Set();
    const templateIds = new Set();
    const campaignIds = new Set();

    if (triggerConfig?.listId) listIds.add(triggerConfig.listId);
    if (triggerConfig?.tagId) tagIds.add(triggerConfig.tagId);
    if (triggerConfig?.formId) formIds.add(triggerConfig.formId);

    for (const node of nodes) {
      const cfg = node?.config && typeof node.config === 'object' ? node.config : {};
      if (node.nodeType === 'TRIGGER') {
        if (cfg.listId) listIds.add(cfg.listId);
        if (cfg.tagId) tagIds.add(cfg.tagId);
        if (cfg.formId) formIds.add(cfg.formId);
      } else if (node.nodeType === 'ACTION') {
        if (cfg.tagId) tagIds.add(cfg.tagId);
        if (cfg.templateId) templateIds.add(cfg.templateId);
        if (cfg.campaignId) campaignIds.add(cfg.campaignId);
      } else if (node.nodeType === 'CONDITION' && Array.isArray(cfg.rules)) {
        for (const r of cfg.rules) {
          if (r.field === 'listMembership' && r.value) listIds.add(String(r.value));
          if (r.field === 'tagMembership' && r.value) tagIds.add(String(r.value));
          if (r.field === 'segmentMembership' && r.value) segmentIds.add(String(r.value));
        }
      }
    }

    const checks = [
      listIds.size > 0
        ? this.prisma.contactList
            .findMany({
              where: { organizationId, deletedAt: null, id: { in: Array.from(listIds) } },
              select: { id: true },
            })
            .then((rows) => ({ label: 'contact list', expected: listIds, found: new Set(rows.map((r) => r.id)) }))
        : null,
      tagIds.size > 0
        ? this.prisma.tag
            .findMany({
              where: { organizationId, id: { in: Array.from(tagIds) } },
              select: { id: true },
            })
            .then((rows) => ({ label: 'tag', expected: tagIds, found: new Set(rows.map((r) => r.id)) }))
        : null,
      formIds.size > 0
        ? this.prisma.signupForm
            .findMany({
              where: { organizationId, deletedAt: null, id: { in: Array.from(formIds) } },
              select: { id: true },
            })
            .then((rows) => ({ label: 'signup form', expected: formIds, found: new Set(rows.map((r) => r.id)) }))
        : null,
      segmentIds.size > 0
        ? this.prisma.segment
            .findMany({
              where: { organizationId, deletedAt: null, id: { in: Array.from(segmentIds) } },
              select: { id: true },
            })
            .then((rows) => ({ label: 'segment', expected: segmentIds, found: new Set(rows.map((r) => r.id)) }))
        : null,
      templateIds.size > 0
        ? this.prisma.emailTemplate
            .findMany({
              where: { organizationId, deletedAt: null, id: { in: Array.from(templateIds) } },
              select: { id: true },
            })
            .then((rows) => ({ label: 'email template', expected: templateIds, found: new Set(rows.map((r) => r.id)) }))
        : null,
      campaignIds.size > 0
        ? this.prisma.campaign
            .findMany({
              where: { organizationId, deletedAt: null, id: { in: Array.from(campaignIds) } },
              select: { id: true },
            })
            .then((rows) => ({ label: 'campaign', expected: campaignIds, found: new Set(rows.map((r) => r.id)) }))
        : null,
    ].filter(Boolean);

    const results = await Promise.all(checks);
    for (const res of results) {
      for (const id of res.expected) {
        if (!res.found.has(id)) {
          errors.push({
            code: 'INVALID_ORG_REFERENCE',
            message: `Referenced ${res.label} (${id}) was not found in this organization.`,
          });
        }
      }
    }

    return errors;
  }

  _buildDefaultTriggerNode(triggerType, triggerConfig = null) {
    const labelMap = {
      CONTACT_CREATED: 'Contact Created',
      CONTACT_UPDATED: 'Contact Updated',
      CONTACT_ADDED_TO_LIST: 'Contact Added to List',
      CONTACT_TAG_ADDED: 'Contact Assigned Tag',
      FORM_SUBMITTED: 'Form Submitted',
    };
    return {
      nodeKey: 'trigger_1',
      nodeType: 'TRIGGER',
      subType: triggerType,
      label: labelMap[triggerType] || 'Trigger',
      config: triggerConfig || {},
      positionX: 0,
      positionY: 0,
      nextNodeKey: null,
      trueNodeKey: null,
      falseNodeKey: null,
    };
  }

  async listWorkflows(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId, deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.triggerType) where.triggerType = query.triggerType;
    if (query.search) {
      where.name = { contains: query.search.trim() };
    }

    const [rows, total] = await Promise.all([
      this.prisma.automationWorkflow.findMany({
        where,
        select: WORKFLOW_SUMMARY_SELECT,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.automationWorkflow.count({ where }),
    ]);

    return {
      items: rows.map((r) => ({
        ...r,
        nodeCount: r._count?.nodes || 0,
        executionCount: r._count?.executions || 0,
        _count: undefined,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async createWorkflow(organizationId, userId, dto) {
    const nodes =
      Array.isArray(dto.nodes) && dto.nodes.length > 0
        ? dto.nodes
        : [this._buildDefaultTriggerNode(dto.triggerType, dto.triggerConfig)];

    const refErrors = await this._verifyReferencedEntities(organizationId, dto.triggerConfig, nodes);
    if (refErrors.length > 0) {
      throw new BadRequestException({
        code: 'INVALID_REFERENCE',
        message: refErrors[0].message,
        errors: refErrors,
      });
    }

    const triggerNode = nodes.find((n) => n.nodeType === 'TRIGGER');

    const created = await this.prisma.$transaction(async (tx) => {
      const wf = await tx.automationWorkflow.create({
        data: {
          organizationId,
          createdByUserId: userId || null,
          updatedByUserId: userId || null,
          name: dto.name,
          description: dto.description ?? null,
          status: 'DRAFT',
          version: 1,
          triggerType: dto.triggerType,
          triggerConfig: dto.triggerConfig ?? triggerNode?.config ?? {},
          entryNodeKey: triggerNode?.nodeKey || null,
          maxStepsPerExecution: dto.maxStepsPerExecution || 50,
        },
      });

      if (nodes.length > 0) {
        await tx.automationNode.createMany({
          data: nodes.map((n) => ({
            organizationId,
            workflowId: wf.id,
            nodeKey: n.nodeKey,
            nodeType: n.nodeType,
            subType: n.subType,
            label: n.label,
            config: n.config ?? {},
            positionX: n.positionX ?? 0,
            positionY: n.positionY ?? 0,
            nextNodeKey: n.nextNodeKey ?? null,
            trueNodeKey: n.trueNodeKey ?? null,
            falseNodeKey: n.falseNodeKey ?? null,
          })),
        });
      }

      return tx.automationWorkflow.findUnique({
        where: { id: wf.id },
        include: { nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] } },
      });
    });

    return created;
  }

  async getWorkflowById(organizationId, workflowId) {
    const workflow = await this.prisma.automationWorkflow.findFirst({
      where: { id: workflowId, organizationId, deletedAt: null },
      include: {
        nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] },
      },
    });
    if (!workflow) {
      throw new NotFoundException('Automation workflow not found.');
    }

    const execGroups = await this.prisma.automationExecution.groupBy({
      by: ['status'],
      where: { organizationId, workflowId: workflow.id },
      _count: { _all: true },
    });
    const byStatus = Object.fromEntries(execGroups.map((g) => [g.status, g._count._all]));

    return {
      ...workflow,
      executionStats: {
        total: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
        running: (byStatus.RUNNING || 0) + (byStatus.PENDING || 0),
        waiting: byStatus.WAITING || 0,
        completed: byStatus.COMPLETED || 0,
        failed: byStatus.FAILED || 0,
        paused: byStatus.PAUSED || 0,
        cancelled: byStatus.CANCELLED || 0,
      },
    };
  }

  async updateWorkflow(organizationId, userId, workflowId, dto) {
    const existing = await this.prisma.automationWorkflow.findFirst({
      where: { id: workflowId, organizationId, deletedAt: null },
      include: { nodes: true },
    });
    if (!existing) {
      throw new NotFoundException('Automation workflow not found.');
    }
    if (existing.status === 'ACTIVE') {
      throw new BadRequestException('Pause this workflow before editing its configuration.');
    }
    if (existing.status === 'CANCELLED') {
      throw new BadRequestException('Cancelled workflows cannot be edited.');
    }
    if (dto.expectedVersion !== undefined && existing.version !== dto.expectedVersion) {
      throw new ConflictException(
        'This workflow was modified by another session. Reload before saving.',
      );
    }

    const nodesToSave = dto.nodes !== undefined ? dto.nodes : existing.nodes;
    const triggerConfigToSave =
      dto.triggerConfig !== undefined ? dto.triggerConfig : existing.triggerConfig;

    const refErrors = await this._verifyReferencedEntities(
      organizationId,
      triggerConfigToSave,
      nodesToSave,
    );
    if (refErrors.length > 0) {
      throw new BadRequestException({
        code: 'INVALID_REFERENCE',
        message: refErrors[0].message,
        errors: refErrors,
      });
    }

    const triggerNode = nodesToSave.find((n) => n.nodeType === 'TRIGGER');

    return this.prisma.$transaction(async (tx) => {
      await tx.automationWorkflow.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.triggerType !== undefined ? { triggerType: dto.triggerType } : {}),
          ...(dto.triggerConfig !== undefined
            ? { triggerConfig: dto.triggerConfig ?? {} }
            : triggerNode?.config !== undefined && dto.nodes !== undefined
              ? { triggerConfig: triggerNode.config ?? {} }
              : {}),
          ...(dto.maxStepsPerExecution !== undefined
            ? { maxStepsPerExecution: dto.maxStepsPerExecution }
            : {}),
          entryNodeKey: triggerNode?.nodeKey || null,
          updatedByUserId: userId || null,
          version: { increment: 1 },
          ...(existing.status === 'READY' ? { status: 'DRAFT' } : {}),
        },
      });

      if (dto.nodes !== undefined) {
        await tx.automationNode.deleteMany({ where: { workflowId: existing.id } });
        if (dto.nodes.length > 0) {
          await tx.automationNode.createMany({
            data: dto.nodes.map((n) => ({
              organizationId,
              workflowId: existing.id,
              nodeKey: n.nodeKey,
              nodeType: n.nodeType,
              subType: n.subType,
              label: n.label,
              config: n.config ?? {},
              positionX: n.positionX ?? 0,
              positionY: n.positionY ?? 0,
              nextNodeKey: n.nextNodeKey ?? null,
              trueNodeKey: n.trueNodeKey ?? null,
              falseNodeKey: n.falseNodeKey ?? null,
            })),
          });
        }
      }

      return tx.automationWorkflow.findUnique({
        where: { id: existing.id },
        include: { nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] } },
      });
    });
  }

  async validateWorkflow(organizationId, workflowId) {
    const workflow = await this.getWorkflowById(organizationId, workflowId);
    const graphResult = validateWorkflowGraph(workflow, workflow.nodes);
    const refErrors = await this._verifyReferencedEntities(
      organizationId,
      workflow.triggerConfig,
      workflow.nodes,
    );
    const errors = [...graphResult.errors, ...refErrors];
    return {
      ...graphResult,
      valid: errors.length === 0,
      errors,
    };
  }

  async publishWorkflow(organizationId, userId, workflowId) {
    const workflow = await this.getWorkflowById(organizationId, workflowId);
    if (workflow.status === 'CANCELLED') {
      throw new BadRequestException('Cancelled workflows cannot be published.');
    }

    const validation = await this.validateWorkflow(organizationId, workflowId);
    if (!validation.valid) {
      throw new BadRequestException({
        code: 'WORKFLOW_VALIDATION_FAILED',
        message: validation.errors[0]?.message || 'Workflow validation failed.',
        errors: validation.errors,
        warnings: validation.warnings,
      });
    }

    const updated = await this.prisma.automationWorkflow.update({
      where: { id: workflow.id },
      data: {
        status: 'ACTIVE',
        entryNodeKey: validation.entryNodeKey,
        publishedAt: new Date(),
        pausedAt: null,
        updatedByUserId: userId || null,
        version: { increment: 1 },
      },
      include: { nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] } },
    });

    return { workflow: updated, validation };
  }

  async pauseWorkflow(organizationId, userId, workflowId) {
    const workflow = await this.getWorkflowById(organizationId, workflowId);
    if (workflow.status !== 'ACTIVE') {
      throw new BadRequestException('Only ACTIVE workflows can be paused.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.automationWorkflow.update({
        where: { id: workflow.id },
        data: {
          status: 'PAUSED',
          pausedAt: new Date(),
          updatedByUserId: userId || null,
        },
        include: { nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] } },
      });

      await tx.automationExecution.updateMany({
        where: {
          organizationId,
          workflowId: workflow.id,
          status: { in: ['PENDING', 'RUNNING', 'WAITING'] },
        },
        data: { status: 'PAUSED' },
      });

      return updated;
    });
  }

  async resumeWorkflow(organizationId, userId, workflowId) {
    const workflow = await this.getWorkflowById(organizationId, workflowId);
    if (workflow.status !== 'PAUSED') {
      throw new BadRequestException('Only PAUSED workflows can be resumed.');
    }

    const validation = await this.validateWorkflow(organizationId, workflowId);
    if (!validation.valid) {
      throw new BadRequestException({
        code: 'WORKFLOW_VALIDATION_FAILED',
        message: validation.errors[0]?.message || 'Fix workflow errors before resuming.',
        errors: validation.errors,
      });
    }

    const updated = await this.prisma.automationWorkflow.update({
      where: { id: workflow.id },
      data: {
        status: 'ACTIVE',
        entryNodeKey: validation.entryNodeKey,
        pausedAt: null,
        updatedByUserId: userId || null,
      },
      include: { nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] } },
    });

    // Re-enqueue paused executions safely from their stored currentNodeKey
    const pausedExecutions = await this.prisma.automationExecution.findMany({
      where: { organizationId, workflowId: workflow.id, status: 'PAUSED' },
      select: { id: true, currentNodeKey: true, scheduledFor: true },
      take: 200,
    });

    for (const ex of pausedExecutions) {
      const targetNode = ex.currentNodeKey || validation.entryNodeKey;
      if (!targetNode) continue;
      const delayMs = ex.scheduledFor ? Math.max(0, new Date(ex.scheduledFor).getTime() - Date.now()) : 0;
      await this.prisma.automationExecution.update({
        where: { id: ex.id },
        data: { status: delayMs > 0 ? 'WAITING' : 'RUNNING' },
      });
      await this.executionService.enqueueExecutionStep({
        organizationId,
        executionId: ex.id,
        workflowId: workflow.id,
        nodeKey: targetNode,
        delayMs,
        attemptTag: `resume_${Date.now()}`,
      });
    }

    return updated;
  }

  async cancelWorkflow(organizationId, userId, workflowId) {
    const workflow = await this.getWorkflowById(organizationId, workflowId);
    if (workflow.status === 'CANCELLED') {
      return workflow;
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.automationWorkflow.update({
        where: { id: workflow.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          updatedByUserId: userId || null,
        },
        include: { nodes: { orderBy: [{ positionY: 'asc' }, { createdAt: 'asc' }] } },
      });

      await tx.automationExecution.updateMany({
        where: {
          organizationId,
          workflowId: workflow.id,
          status: { in: ['PENDING', 'RUNNING', 'WAITING', 'PAUSED'] },
        },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
      });

      return updated;
    });
  }

  async listExecutions(organizationId, workflowId = null, query = {}) {
    if (workflowId) {
      const exists = await this.prisma.automationWorkflow.findFirst({
        where: { id: workflowId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!exists) {
        throw new NotFoundException('Automation workflow not found.');
      }
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId };
    if (workflowId) where.workflowId = workflowId;
    if (query.status) where.status = query.status;
    if (query.contactId) where.contactId = query.contactId;
    if (query.search) {
      const term = query.search.trim();
      where.contact = {
        OR: [
          { email: { contains: term } },
          { firstName: { contains: term } },
          { lastName: { contains: term } },
        ],
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.automationExecution.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        include: {
          workflow: { select: { id: true, name: true, triggerType: true } },
          contact: { select: { id: true, email: true, firstName: true, lastName: true } },
          _count: { select: { steps: true } },
        },
      }),
      this.prisma.automationExecution.count({ where }),
    ]);

    return {
      items: items.map((e) => ({
        ...e,
        stepHistoryCount: e._count?.steps || 0,
        _count: undefined,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getExecutionById(organizationId, executionId) {
    const execution = await this.prisma.automationExecution.findFirst({
      where: { id: executionId, organizationId },
      include: {
        workflow: {
          select: { id: true, name: true, status: true, triggerType: true, version: true },
        },
        contact: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            status: true,
            consentStatus: true,
            verificationStatus: true,
          },
        },
        steps: {
          orderBy: [{ createdAt: 'asc' }],
        },
      },
    });
    if (!execution) {
      throw new NotFoundException('Automation execution not found.');
    }
    return execution;
  }

  async retryExecution(organizationId, executionId) {
    const execution = await this.getExecutionById(organizationId, executionId);
    if (execution.status !== 'FAILED') {
      throw new BadRequestException('Only FAILED executions can be retried.');
    }
    if (execution.workflow?.status !== 'ACTIVE') {
      throw new BadRequestException('Workflow must be ACTIVE to retry an execution.');
    }
    if (!execution.currentNodeKey) {
      throw new BadRequestException('Execution has no node key to retry from.');
    }

    const updated = await this.prisma.automationExecution.update({
      where: { id: execution.id },
      data: {
        status: 'RUNNING',
        errorCode: null,
        errorMessage: null,
      },
    });

    await this.executionService.enqueueExecutionStep({
      organizationId,
      executionId: execution.id,
      workflowId: execution.workflowId,
      nodeKey: execution.currentNodeKey,
      attemptTag: `retry_${Date.now()}`,
    });

    return updated;
  }

  /**
   * Handles domain trigger events and enrolls matching ACTIVE workflows idempotently.
   * Duplicate trigger prevention enforced by UNIQUE(workflow_id, contact_id, trigger_event_key).
   */
  async handleDomainTrigger({
    organizationId,
    triggerType,
    contactId,
    listId = null,
    tagId = null,
    formId = null,
    updatedFields = [],
    eventKey = null,
    skipEnqueue = false,
  }) {
    const workflows = await this.prisma.automationWorkflow.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: 'ACTIVE',
        triggerType,
      },
      include: {
        nodes: {
          where: { nodeType: 'TRIGGER' },
          take: 1,
        },
      },
    });

    if (workflows.length === 0) {
      return { dispatched: true, enrolledCount: 0, enrolledExecutionIds: [] };
    }

    const enrolledExecutionIds = [];
    const safeEventKey = String(
      eventKey || `${triggerType}:${listId || tagId || 'contact'}`,
    ).slice(0, 180);

    for (const wf of workflows) {
      const triggerNode = wf.nodes[0];
      const cfg = (triggerNode?.config && typeof triggerNode.config === 'object'
        ? triggerNode.config
        : wf.triggerConfig) || {};

      if (triggerType === 'CONTACT_ADDED_TO_LIST' && cfg.listId && cfg.listId !== listId) {
        continue;
      }
      if (triggerType === 'CONTACT_TAG_ADDED' && cfg.tagId && cfg.tagId !== tagId) {
        continue;
      }
      if (triggerType === 'FORM_SUBMITTED' && cfg.formId && cfg.formId !== formId) {
        continue;
      }
      if (
        triggerType === 'CONTACT_UPDATED' &&
        Array.isArray(cfg.updatedFields) &&
        cfg.updatedFields.length > 0 &&
        Array.isArray(updatedFields) &&
        !updatedFields.some((f) => cfg.updatedFields.includes(f))
      ) {
        continue;
      }

      const entryNodeKey = wf.entryNodeKey || triggerNode?.nodeKey;
      if (!entryNodeKey) continue;

      try {
        const execution = await this.prisma.automationExecution.create({
          data: {
            organizationId,
            workflowId: wf.id,
            workflowVersion: wf.version,
            contactId,
            triggerEventKey: safeEventKey,
            status: 'PENDING',
            currentNodeKey: entryNodeKey,
            stepCount: 0,
          },
          select: { id: true },
        });
        enrolledExecutionIds.push(execution.id);

        if (!skipEnqueue) {
          await this.executionService.enqueueExecutionStep({
            organizationId,
            executionId: execution.id,
            workflowId: wf.id,
            nodeKey: entryNodeKey,
          });
        }
      } catch (err) {
        // Prisma P2002 = duplicate (workflowId, contactId, triggerEventKey) -> safely ignored!
        if (err?.code === 'P2002') {
          continue;
        }
        this.logger.warn(
          `Failed enrolling contact in workflow=${wf.id}: ${err?.message?.slice(0, 80)}`,
        );
      }
    }

    return {
      dispatched: true,
      enrolledCount: enrolledExecutionIds.length,
      enrolledExecutionIds,
    };
  }
}
