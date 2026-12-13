---
name: User Experience
description: Design flows, states and feedback that respect the user's time and attention. Use when shaping a workflow, reviewing an interaction, or deciding what the interface should do next.
---

# User Experience

UX is the shape of the journey, not the paint. Optimize for confidence and recovery.

## Principles

- **User's goal first.** Every screen answers "what do I do here?" in one line.
- **Progressive disclosure.** Show the common 80% immediately; tuck the rest behind
  Advanced. The property inspector is the model example.
- **Direct manipulation.** Click the thing to edit the thing. Keep the selection visible
  across hierarchy, canvas and inspector.
- **Immediate feedback.** Every action has a state change within ~100ms; longer work shows
  progress.
- **Forgiving.** Undo/redo everywhere, confirm only destructive irreversible actions,
  autosave drafts.
- **Consistency.** Same control, same behaviour. Enums look the same everywhere.
- **Empty, loading, error, success** are designed states, not afterthoughts.
- **Don't move the user's cheese.** No surprise reordering, no modal on top of modal.
- **Keyboard first for power users**: shortcuts for add, delete, duplicate, undo, save.

## Checklist

- [ ] Primary action obvious on every screen.
- [ ] Every destructive action is undoable or confirmed.
- [ ] Empty states explain the next step.
- [ ] Errors say what happened and how to fix it.
- [ ] Focus is managed after dialogs, deletes and panel changes.
- [ ] The flow works with keyboard only.
- [ ] Nothing blocks the user without an escape.

## In this project

- Selection is shared between hierarchy, canvas and inspector.
- Overrides are visible, never silent.
- The project folder is explicit: the user always knows what is saved where.
