import {
  AUTOMATION_TRIGGER_TYPES,
  MAX_NODES_PER_WORKFLOW,
  computeWaitDelayMs,
} from './automations.constants';
import {
  actionConfigSchema,
  conditionConfigSchema,
  triggerConfigSchema,
  waitConfigSchema,
} from './automations.schemas';

/**
 * Validates an automation workflow graph purely in memory (node uniqueness,
 * trigger integrity, dangling edges, self-loops, cycles, reachability, and
 * strict node configuration schemas).
 *
 * Returns { valid, errors, warnings, entryNodeKey, stats }.
 */
export function validateWorkflowGraph(workflow = {}, nodes = []) {
  const errors = [];
  const warnings = [];

  if (!workflow.triggerType || !AUTOMATION_TRIGGER_TYPES.includes(workflow.triggerType)) {
    errors.push({
      code: 'INVALID_TRIGGER_TYPE',
      message: 'A valid workflow trigger type is required.',
    });
  }

  if (!Array.isArray(nodes) || nodes.length === 0) {
    errors.push({
      code: 'EMPTY_WORKFLOW',
      message: 'Workflow must contain at least one trigger node.',
    });
    return {
      valid: false,
      errors,
      warnings,
      entryNodeKey: null,
      stats: { nodeCount: 0, actionCount: 0, conditionCount: 0, waitCount: 0 },
    };
  }

  if (nodes.length > MAX_NODES_PER_WORKFLOW) {
    errors.push({
      code: 'TOO_MANY_NODES',
      message: `Workflow cannot contain more than ${MAX_NODES_PER_WORKFLOW} nodes.`,
    });
  }

  const nodeMap = new Map();
  const triggerNodes = [];
  let actionCount = 0;
  let conditionCount = 0;
  let waitCount = 0;

  for (const node of nodes) {
    if (!node?.nodeKey) {
      errors.push({ code: 'MISSING_NODE_KEY', message: 'Every node must have a nodeKey.' });
      continue;
    }
    if (nodeMap.has(node.nodeKey)) {
      errors.push({
        code: 'DUPLICATE_NODE_KEY',
        nodeKey: node.nodeKey,
        message: `Duplicate node key "${node.nodeKey}".`,
      });
      continue;
    }
    nodeMap.set(node.nodeKey, node);

    if (node.nodeType === 'TRIGGER') triggerNodes.push(node);
    else if (node.nodeType === 'ACTION') actionCount += 1;
    else if (node.nodeType === 'CONDITION') conditionCount += 1;
    else if (node.nodeType === 'WAIT') waitCount += 1;
  }

  if (triggerNodes.length !== 1) {
    errors.push({
      code: 'INVALID_TRIGGER_COUNT',
      message: `Workflow must have exactly 1 trigger node (found ${triggerNodes.length}).`,
    });
  }

  const triggerNode = triggerNodes[0] || null;
  if (triggerNode && workflow.triggerType && triggerNode.subType !== workflow.triggerType) {
    errors.push({
      code: 'TRIGGER_MISMATCH',
      nodeKey: triggerNode.nodeKey,
      message: `Trigger node subType "${triggerNode.subType}" does not match workflow triggerType "${workflow.triggerType}".`,
    });
  }

  if (actionCount === 0) {
    errors.push({
      code: 'NO_ACTION_NODE',
      message: 'Workflow must include at least one action node before publishing.',
    });
  }

  // Validate individual node configs and outgoing edge targets
  for (const node of nodeMap.values()) {
    const cfg = node.config && typeof node.config === 'object' ? node.config : {};

    if (node.nodeType === 'TRIGGER') {
      const parsed = triggerConfigSchema.safeParse(cfg);
      if (!parsed.success) {
        errors.push({
          code: 'INVALID_TRIGGER_CONFIG',
          nodeKey: node.nodeKey,
          message: `Trigger config invalid: ${parsed.error.issues[0]?.message || 'invalid'}`,
        });
      } else {
        if (node.subType === 'CONTACT_ADDED_TO_LIST' && !parsed.data.listId) {
          errors.push({
            code: 'MISSING_TRIGGER_LIST',
            nodeKey: node.nodeKey,
            message: 'Select a contact list for the "Contact Added to List" trigger.',
          });
        }
        if (node.subType === 'CONTACT_TAG_ADDED' && !parsed.data.tagId) {
          errors.push({
            code: 'MISSING_TRIGGER_TAG',
            nodeKey: node.nodeKey,
            message: 'Select a tag for the "Contact Assigned Tag" trigger.',
          });
        }
        if (node.subType === 'FORM_SUBMITTED' && !parsed.data.formId) {
          errors.push({
            code: 'MISSING_TRIGGER_FORM',
            nodeKey: node.nodeKey,
            message: 'Select a signup form for the "Form Submitted" trigger.',
          });
        }
      }
      if (node.trueNodeKey || node.falseNodeKey) {
        errors.push({
          code: 'INVALID_BRANCH_EDGE',
          nodeKey: node.nodeKey,
          message: 'Trigger nodes cannot define true/false branch edges.',
        });
      }
    } else if (node.nodeType === 'CONDITION') {
      const parsed = conditionConfigSchema.safeParse(cfg);
      if (!parsed.success) {
        errors.push({
          code: 'INVALID_CONDITION_CONFIG',
          nodeKey: node.nodeKey,
          message: `Condition config invalid: ${parsed.error.issues[0]?.message || 'invalid'}`,
        });
      } else {
        for (const rule of parsed.data.rules) {
          if (rule.field === 'customField' && !rule.customFieldKey) {
            errors.push({
              code: 'MISSING_CUSTOM_FIELD_KEY',
              nodeKey: node.nodeKey,
              message: 'Custom field condition rules require customFieldKey.',
            });
          }
          if (
            ['listMembership', 'tagMembership', 'segmentMembership'].includes(rule.field) &&
            (typeof rule.value !== 'string' || !rule.value.trim())
          ) {
            errors.push({
              code: 'MISSING_REFERENCE_VALUE',
              nodeKey: node.nodeKey,
              message: `Condition rule "${rule.field}" requires a target identifier value.`,
            });
          }
        }
      }
      if (!node.trueNodeKey && !node.falseNodeKey) {
        warnings.push({
          code: 'EMPTY_CONDITION_BRANCHES',
          nodeKey: node.nodeKey,
          message: `Condition "${node.label}" has no outgoing YES/NO branch connected.`,
        });
      }
    } else if (node.nodeType === 'WAIT') {
      const parsed = waitConfigSchema.safeParse(cfg);
      if (!parsed.success) {
        errors.push({
          code: 'INVALID_WAIT_CONFIG',
          nodeKey: node.nodeKey,
          message: `Wait config invalid: ${parsed.error.issues[0]?.message || 'invalid'}`,
        });
      } else if (computeWaitDelayMs(parsed.data.duration, parsed.data.unit) <= 0) {
        errors.push({
          code: 'INVALID_WAIT_DELAY',
          nodeKey: node.nodeKey,
          message: 'Wait delay duration must be greater than zero.',
        });
      }
      if (node.trueNodeKey || node.falseNodeKey) {
        errors.push({
          code: 'INVALID_BRANCH_EDGE',
          nodeKey: node.nodeKey,
          message: 'Wait nodes cannot define true/false branch edges.',
        });
      }
    } else if (node.nodeType === 'ACTION') {
      const parsed = actionConfigSchema.safeParse(cfg);
      if (!parsed.success) {
        errors.push({
          code: 'INVALID_ACTION_CONFIG',
          nodeKey: node.nodeKey,
          message: `Action config invalid: ${parsed.error.issues[0]?.message || 'invalid'}`,
        });
      } else {
        const ac = parsed.data;
        if ((node.subType === 'ADD_TAG' || node.subType === 'REMOVE_TAG') && !ac.tagId) {
          errors.push({
            code: 'MISSING_ACTION_TAG',
            nodeKey: node.nodeKey,
            message: `Action "${node.label}" requires a tagId.`,
          });
        }
        if (node.subType === 'UPDATE_CONTACT' && !ac.field && !ac.customFieldKey) {
          errors.push({
            code: 'MISSING_UPDATE_FIELD',
            nodeKey: node.nodeKey,
            message: `Action "${node.label}" requires either a profile field or customFieldKey.`,
          });
        }
        if (node.subType === 'SEND_EMAIL' && !ac.templateId && !ac.campaignId) {
          errors.push({
            code: 'MISSING_EMAIL_REFERENCE',
            nodeKey: node.nodeKey,
            message: `Send email action "${node.label}" requires a templateId or campaignId.`,
          });
        }
        if (node.subType === 'SEND_EMAIL') {
          warnings.push({
            code: 'SMTP_DISABLED_NOTICE',
            nodeKey: node.nodeKey,
            message:
              'Automated email delivery remains disabled while SMTP_ENABLED=false. Runs will record an explicit non-sending status.',
          });
        }
      }
      if (node.trueNodeKey || node.falseNodeKey) {
        errors.push({
          code: 'INVALID_BRANCH_EDGE',
          nodeKey: node.nodeKey,
          message: 'Action nodes cannot define true/false branch edges.',
        });
      }
    }

    // Edge target existence & self-loop checks
    const edges = [
      ['nextNodeKey', node.nextNodeKey],
      ['trueNodeKey', node.trueNodeKey],
      ['falseNodeKey', node.falseNodeKey],
    ];
    for (const [edgeName, targetKey] of edges) {
      if (!targetKey) continue;
      if (targetKey === node.nodeKey) {
        errors.push({
          code: 'SELF_LOOP',
          nodeKey: node.nodeKey,
          message: `Node "${node.label}" cannot link to itself (${edgeName}).`,
        });
      } else if (!nodeMap.has(targetKey)) {
        errors.push({
          code: 'INVALID_CONNECTION',
          nodeKey: node.nodeKey,
          message: `Node "${node.label}" references missing target "${targetKey}" (${edgeName}).`,
        });
      } else {
        const target = nodeMap.get(targetKey);
        if (target?.nodeType === 'TRIGGER') {
          errors.push({
            code: 'EDGE_TO_TRIGGER',
            nodeKey: node.nodeKey,
            message: `Node "${node.label}" cannot connect back to the trigger node.`,
          });
        }
      }
    }
  }

  // Cycle detection via 3-color DFS (0=unvisited, 1=visiting, 2=visited)
  const color = new Map();
  let cycleFound = false;

  const getOutgoing = (n) => {
    const out = [];
    if (n.nodeType === 'CONDITION') {
      if (n.trueNodeKey && nodeMap.has(n.trueNodeKey)) out.push(n.trueNodeKey);
      if (n.falseNodeKey && nodeMap.has(n.falseNodeKey)) out.push(n.falseNodeKey);
      if (n.nextNodeKey && nodeMap.has(n.nextNodeKey)) out.push(n.nextNodeKey);
    } else if (n.nextNodeKey && nodeMap.has(n.nextNodeKey)) {
      out.push(n.nextNodeKey);
    }
    return out;
  };

  function dfs(key) {
    color.set(key, 1);
    const node = nodeMap.get(key);
    if (node) {
      for (const nextKey of getOutgoing(node)) {
        const state = color.get(nextKey) || 0;
        if (state === 1) {
          cycleFound = true;
          errors.push({
            code: 'CYCLE_DETECTED',
            nodeKey: key,
            message: `Workflow contains a loop between "${key}" and "${nextKey}". Loops are not allowed.`,
          });
          return;
        }
        if (state === 0) dfs(nextKey);
        if (cycleFound) return;
      }
    }
    color.set(key, 2);
  }

  for (const key of nodeMap.keys()) {
    if ((color.get(key) || 0) === 0) dfs(key);
    if (cycleFound) break;
  }

  // Reachability BFS from trigger node
  const reachable = new Set();
  if (triggerNode) {
    const queue = [triggerNode.nodeKey];
    while (queue.length > 0) {
      const currentKey = queue.shift();
      if (reachable.has(currentKey)) continue;
      reachable.add(currentKey);
      const current = nodeMap.get(currentKey);
      if (!current) continue;
      for (const nextKey of getOutgoing(current)) {
        if (!reachable.has(nextKey)) queue.push(nextKey);
      }
    }

    if (!triggerNode.nextNodeKey) {
      errors.push({
        code: 'TRIGGER_UNCONNECTED',
        nodeKey: triggerNode.nodeKey,
        message: 'Connect the trigger node to the first step in your workflow.',
      });
    }

    for (const node of nodeMap.values()) {
      if (!reachable.has(node.nodeKey)) {
        warnings.push({
          code: 'UNREACHABLE_NODE',
          nodeKey: node.nodeKey,
          message: `Node "${node.label}" is disconnected and will never execute.`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    entryNodeKey: triggerNode?.nodeKey || null,
    stats: {
      nodeCount: nodeMap.size,
      actionCount,
      conditionCount,
      waitCount,
      reachableCount: reachable.size,
    },
  };
}
