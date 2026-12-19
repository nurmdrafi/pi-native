# Event emitter contract

on(event, fn) and once(event, fn) register listeners and return an unsubscribe
function. emit(event, ...args) visits a snapshot in registration order.
Unsubscribing during an emit affects subsequent emits. A once listener is
consumed before it runs, including when another listener triggers a nested emit.
Each once registration can run at most once across all nested emits.
