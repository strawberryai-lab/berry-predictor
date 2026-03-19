import type { JournalEntry } from '../../types';
import CumulativeChart from './CumulativeChart';
import EntryScatter from './EntryScatter';
import OddsMovementChart from './OddsMovementChart';
import SignalRadar from './SignalRadar';
import TradeTrajectory from './TradeTrajectory';

interface Props { journal: JournalEntry[] }

export default function ChartsPanel({ journal }: Props) {
  if (journal.length === 0) return null;

  return (
    <div className="mt-6">
      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
      >
        <CumulativeChart journal={journal} />
        <EntryScatter journal={journal} />
        <OddsMovementChart journal={journal} />
        <SignalRadar journal={journal} />
        <TradeTrajectory journal={journal} />
      </div>
    </div>
  );
}
