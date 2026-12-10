import BOOTS from '../../data/fixtures/stratz/item-boot-purchase-hero-1-position-1-legend-ancient.json' with { type: 'json' };
import FULL from '../../data/fixtures/stratz/item-full-purchase-hero-1-position-1-legend-ancient.json' with { type: 'json' };
import STARTING from '../../data/fixtures/stratz/item-starting-purchase-hero-1-position-1-legend-ancient.json' with { type: 'json' };

// The saved answers came from three separate queries. The app asks for all three lists at once, so tests join them into one answer.
export const ANTI_MAGE_CARRY = {
  data: { heroStats: { ...STARTING.data.heroStats, ...FULL.data.heroStats, ...BOOTS.data.heroStats } },
};
