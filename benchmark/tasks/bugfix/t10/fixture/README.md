# Ledger transfers

createLedger(initial) copies the initial account balances. transfer(id, from,
to, amount) moves a positive safe integer between distinct existing accounts.
Reject invalid amounts, unknown accounts, identical accounts and insufficient
funds with RangeError, leaving all balances unchanged. Successful transfers
return true. Repeating the same id and arguments returns false without changing
balances. Reusing an id with different arguments throws RangeError. Failed
transfers do not reserve an id. balance(account) returns the balance or undefined
for an unknown account.
