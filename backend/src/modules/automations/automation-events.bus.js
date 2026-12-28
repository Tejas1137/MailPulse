let activeHandler = null;

/**
 * Lightweight domain event bridge so Contacts/Lists/Tags services can emit
 * automation triggers without introducing circular module dependencies or
 * breaking standalone unit tests.
 */
export function registerAutomationTriggerHandler(handler) {
  if (typeof handler === 'function') {
    activeHandler = handler;
  }
  return () => {
    if (activeHandler === handler) {
      activeHandler = null;
    }
  };
}

export async function emitAutomationTrigger(event) {
  if (!activeHandler || !event?.organizationId || !event?.triggerType || !event?.contactId) {
    return { dispatched: false, enrolledCount: 0 };
  }
  try {
    return await activeHandler(event);
  } catch (err) {
    // Non-blocking: domain writes must not fail because automation enrollment errored.
    return {
      dispatched: false,
      enrolledCount: 0,
      error: err?.message ? String(err.message).slice(0, 120) : 'trigger_error',
    };
  }
}
