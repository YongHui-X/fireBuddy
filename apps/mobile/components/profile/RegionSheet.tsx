import { useState } from 'react';

import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { RegionPicker, type RegionChoice } from './RegionPicker';

/**
 * Change country and currency from Profile. Mounted only while open, so it always starts from the
 * saved country. Currency settings belong to the financial dataset and are edited separately.
 */
export function RegionSheet({ initial, onClose, onSave }: { initial: RegionChoice; onClose: () => void; onSave: (choice: RegionChoice) => void }) {
  const [choice, setChoice] = useState<RegionChoice>(initial);
  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Country"
      description="Country controls regional features. Your account currency stays fixed; reporting currency is managed separately."
      footer={<Button label="Save" variant="primary" block onPress={() => onSave(choice)} />}
    >
      <RegionPicker countryOnly value={choice} onChange={setChoice} />
    </BottomSheet>
  );
}
