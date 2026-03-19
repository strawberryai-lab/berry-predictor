export interface Recalibration {
  timestamp: string;
  seconds_remaining: number;
  btc_spot_price: number;
  btc_price_change: number;
  up_odds: number;
  down_odds: number;
  order_book_imbalance: number;
  action: 'hold' | 'cut_loss' | 'take_profit';
  note: string;
}

export interface JournalEntry {
  id: number;
  timestamp: string;
  market_slug: string;
  market_window: string;
  seconds_remaining: number;
  btc_spot_price: number;
  btc_price_to_beat: number;
  btc_price_change_at_prediction: number;
  up_odds: number;
  down_odds: number;
  order_book_imbalance: number;
  funding_rate: number;
  prediction: 'Up' | 'Down';
  thesis: string;
  recalibrations: Recalibration[];
  exit_timestamp: string | null;
  exit_action: 'hold' | 'cut_loss' | 'take_profit' | null;
  exit_up_odds: number | null;
  exit_down_odds: number | null;
  final_up_odds: number | null;
  final_down_odds: number | null;
  position_held_seconds: number | null;
  result: 'won' | 'lost' | 'n/a';
}

export interface LiveData {
  timeframe: string;
  current_timestamp: string;
  market_start_timestamp: string;
  market_end_timestamp: string;
  seconds_remaining: number;
  up_price: number;
  down_price: number;
  btc_spot_price: number;
  btc_price_to_beat: number;
  btc_price_change: number;
  current_slug: string;
  order_book: {
    imbalance: number;
    bid_total_btc: number;
    ask_total_btc: number;
    bid_ask_ratio: number;
    spread_pct: number;
    best_bid: number;
    best_ask: number;
  };
  funding_rate: number;
  funding_time: string;
  open_interest_btc: number;
  previous_winner: string | null;
  previous_slug: string | null;
}
