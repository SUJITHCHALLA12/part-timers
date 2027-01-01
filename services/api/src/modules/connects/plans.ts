/**
 * Coin purchasing plans. Prices are server-owned: clients only send a
 * plan id, never an amount, so a tampered client cannot name its own
 * price. Coins are in-app credits (10 coins = 1 connect) and are not
 * cash-redeemable. Owner can retune prices here in one place.
 */
export interface CoinPlan {
  id: string;
  name: string;
  coins: number;
  bonus_coins: number;
  total_coins: number;
  price_paise: number;
  currency: "INR";
  /** Whole connects the total coins exchange for (10 coins = 1). */
  connects_value: number;
  popular: boolean;
}

function plan(
  id: string, name: string, coins: number, bonus: number,
  pricePaise: number, popular = false
): CoinPlan {
  const total = coins + bonus;
  return {
    id, name, coins, bonus_coins: bonus, total_coins: total,
    price_paise: pricePaise, currency: "INR",
    connects_value: Math.floor(total / 10), popular
  };
}

export const COIN_PLANS: CoinPlan[] = [
  plan("starter", "Starter", 100, 0, 4900),
  plan("plus", "Plus", 300, 30, 12900, true),
  plan("pro", "Pro", 1000, 150, 39900)
];

export function findCoinPlan(id: string): CoinPlan | undefined {
  return COIN_PLANS.find((p) => p.id === id);
}
