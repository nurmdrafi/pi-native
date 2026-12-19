export function createLedger(initial) {
  const balances = new Map(Object.entries(initial));
  const transfers = new Map();
  return {
    balance(account) { return balances.get(account); },
    transfer(id, from, to, amount) {
      if (transfers.has(id)) return false;
      balances.set(from, balances.get(from) - amount);
      balances.set(to, balances.get(to) + amount);
      transfers.set(id, true);
      return true;
    },
  };
}
