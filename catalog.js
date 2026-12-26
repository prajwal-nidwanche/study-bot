const TIERS = [
  { id: 'leather_wood', armorName: 'Leather', toolName: 'Wood', price: 100, emoji: '🟤' },
  { id: 'copper', armorName: 'Copper', toolName: 'Copper', price: 500, emoji: '🟠' },
  { id: 'iron', armorName: 'Iron', toolName: 'Iron', price: 1500, emoji: '⚪' },
  { id: 'gold', armorName: 'Gold', toolName: 'Gold', price: 2500, emoji: '🟡' },
  { id: 'diamond', armorName: 'Diamond', toolName: 'Diamond', price: 5000, emoji: '💎' },
  { id: 'netherite', armorName: 'Netherite', toolName: 'Netherite', price: 10000, emoji: '🖤' },
];

const ARMOR_SLOTS = [
  { slot: 'helmet', label: 'Helmet', emoji: '🪖' },
  { slot: 'chestplate', label: 'Chestplate', emoji: '🦺' },
  { slot: 'leggings', label: 'Leggings', emoji: '👖' },
  { slot: 'boots', label: 'Boots', emoji: '👢' },
];

const TOOL_SLOTS = [
  { slot: 'sword', label: 'Sword', emoji: '⚔️' },
  { slot: 'axe', label: 'Axe', emoji: '🪓' },
  { slot: 'pickaxe', label: 'Pickaxe', emoji: '⛏️' },
  { slot: 'shield', label: 'Shield', emoji: '🛡️' },
];

const EQUIP_SLOTS = [
  { slot: 'helmet', label: 'Helmet', emoji: '🪖' },
  { slot: 'chestplate', label: 'Chestplate', emoji: '🦺' },
  { slot: 'leggings', label: 'Leggings', emoji: '👖' },
  { slot: 'boots', label: 'Boots', emoji: '👢' },
  { slot: 'sword', label: 'Sword', emoji: '⚔️' },
  { slot: 'axe', label: 'Axe', emoji: '🪓' },
  { slot: 'pickaxe', label: 'Pickaxe', emoji: '⛏️' },
  { slot: 'shield', label: 'Shield', emoji: '🛡️' },
  { slot: 'book', label: 'Book', emoji: '📖' },
  { slot: 'flag', label: 'Country Flag', emoji: '🏳️' },
];

// All 196 countries (193 UN members + Vatican City, Palestine, Taiwan)
const COUNTRIES = [
  ['AF', 'Afghanistan'], ['AL', 'Albania'], ['DZ', 'Algeria'], ['AD', 'Andorra'],
  ['AO', 'Angola'], ['AG', 'Antigua and Barbuda'], ['AR', 'Argentina'], ['AM', 'Armenia'],
  ['AU', 'Australia'], ['AT', 'Austria'], ['AZ', 'Azerbaijan'], ['BS', 'Bahamas'],
  ['BH', 'Bahrain'], ['BD', 'Bangladesh'], ['BB', 'Barbados'], ['BY', 'Belarus'],
  ['BE', 'Belgium'], ['BZ', 'Belize'], ['BJ', 'Benin'], ['BT', 'Bhutan'],
  ['BO', 'Bolivia'], ['BA', 'Bosnia and Herzegovina'], ['BW', 'Botswana'], ['BR', 'Brazil'],
  ['BN', 'Brunei'], ['BG', 'Bulgaria'], ['BF', 'Burkina Faso'], ['BI', 'Burundi'],
  ['CV', 'Cabo Verde'], ['KH', 'Cambodia'], ['CM', 'Cameroon'], ['CA', 'Canada'],
  ['CF', 'Central African Republic'], ['TD', 'Chad'], ['CL', 'Chile'], ['CN', 'China'],
  ['CO', 'Colombia'], ['KM', 'Comoros'], ['CG', 'Congo'], ['CD', 'Congo (DRC)'],
  ['CR', 'Costa Rica'], ['CI', "Cote d'Ivoire"], ['HR', 'Croatia'], ['CU', 'Cuba'],
  ['CY', 'Cyprus'], ['CZ', 'Czechia'], ['DK', 'Denmark'], ['DJ', 'Djibouti'],
  ['DM', 'Dominica'], ['DO', 'Dominican Republic'], ['EC', 'Ecuador'], ['EG', 'Egypt'],
  ['SV', 'El Salvador'], ['GQ', 'Equatorial Guinea'], ['ER', 'Eritrea'], ['EE', 'Estonia'],
  ['SZ', 'Eswatini'], ['ET', 'Ethiopia'], ['FJ', 'Fiji'], ['FI', 'Finland'],
  ['FR', 'France'], ['GA', 'Gabon'], ['GM', 'Gambia'], ['GE', 'Georgia'],
  ['DE', 'Germany'], ['GH', 'Ghana'], ['GR', 'Greece'], ['GD', 'Grenada'],
  ['GT', 'Guatemala'], ['GN', 'Guinea'], ['GW', 'Guinea-Bissau'], ['GY', 'Guyana'],
  ['HT', 'Haiti'], ['HN', 'Honduras'], ['HU', 'Hungary'], ['IS', 'Iceland'],
  ['IN', 'India'], ['ID', 'Indonesia'], ['IR', 'Iran'], ['IQ', 'Iraq'],
  ['IE', 'Ireland'], ['IL', 'Israel'], ['IT', 'Italy'], ['JM', 'Jamaica'],
  ['JP', 'Japan'], ['JO', 'Jordan'], ['KZ', 'Kazakhstan'], ['KE', 'Kenya'],
  ['KI', 'Kiribati'], ['KP', 'North Korea'], ['KR', 'South Korea'], ['KW', 'Kuwait'],
  ['KG', 'Kyrgyzstan'], ['LA', 'Laos'], ['LV', 'Latvia'], ['LB', 'Lebanon'],
  ['LS', 'Lesotho'], ['LR', 'Liberia'], ['LY', 'Libya'], ['LI', 'Liechtenstein'],
  ['LT', 'Lithuania'], ['LU', 'Luxembourg'], ['MG', 'Madagascar'], ['MW', 'Malawi'],
  ['MY', 'Malaysia'], ['MV', 'Maldives'], ['ML', 'Mali'], ['MT', 'Malta'],
  ['MH', 'Marshall Islands'], ['MR', 'Mauritania'], ['MU', 'Mauritius'], ['MX', 'Mexico'],
  ['FM', 'Micronesia'], ['MD', 'Moldova'], ['MC', 'Monaco'], ['MN', 'Mongolia'],
  ['ME', 'Montenegro'], ['MA', 'Morocco'], ['MZ', 'Mozambique'], ['MM', 'Myanmar'],
  ['NA', 'Namibia'], ['NR', 'Nauru'], ['NP', 'Nepal'], ['NL', 'Netherlands'],
  ['NZ', 'New Zealand'], ['NI', 'Nicaragua'], ['NE', 'Niger'], ['NG', 'Nigeria'],
  ['MK', 'North Macedonia'], ['NO', 'Norway'], ['OM', 'Oman'], ['PK', 'Pakistan'],
  ['PW', 'Palau'], ['PS', 'Palestine'], ['PA', 'Panama'], ['PG', 'Papua New Guinea'],
  ['PY', 'Paraguay'], ['PE', 'Peru'], ['PH', 'Philippines'], ['PL', 'Poland'],
  ['PT', 'Portugal'], ['QA', 'Qatar'], ['RO', 'Romania'], ['RU', 'Russia'],
  ['RW', 'Rwanda'], ['KN', 'Saint Kitts and Nevis'], ['LC', 'Saint Lucia'],
  ['VC', 'Saint Vincent and the Grenadines'], ['WS', 'Samoa'], ['SM', 'San Marino'],
  ['ST', 'Sao Tome and Principe'], ['SA', 'Saudi Arabia'], ['SN', 'Senegal'],
  ['RS', 'Serbia'], ['SC', 'Seychelles'], ['SL', 'Sierra Leone'], ['SG', 'Singapore'],
  ['SK', 'Slovakia'], ['SI', 'Slovenia'], ['SB', 'Solomon Islands'], ['SO', 'Somalia'],
  ['ZA', 'South Africa'], ['SS', 'South Sudan'], ['ES', 'Spain'], ['LK', 'Sri Lanka'],
  ['SD', 'Sudan'], ['SR', 'Suriname'], ['SE', 'Sweden'], ['CH', 'Switzerland'],
  ['SY', 'Syria'], ['TW', 'Taiwan'], ['TJ', 'Tajikistan'], ['TZ', 'Tanzania'],
  ['TH', 'Thailand'], ['TL', 'Timor-Leste'], ['TG', 'Togo'], ['TO', 'Tonga'],
  ['TT', 'Trinidad and Tobago'], ['TN', 'Tunisia'], ['TR', 'Turkey'], ['TM', 'Turkmenistan'],
  ['TV', 'Tuvalu'], ['UG', 'Uganda'], ['UA', 'Ukraine'], ['AE', 'United Arab Emirates'],
  ['GB', 'United Kingdom'], ['US', 'United States'], ['UY', 'Uruguay'], ['UZ', 'Uzbekistan'],
  ['VU', 'Vanuatu'], ['VA', 'Vatican City'], ['VE', 'Venezuela'], ['VN', 'Vietnam'],
  ['YE', 'Yemen'], ['ZM', 'Zambia'], ['ZW', 'Zimbabwe'],
];

function codeToFlagEmoji(code) {
  return [...code.toUpperCase()]
    .map((ch) => String.fromCodePoint(0x1f1e6 + ch.charCodeAt(0) - 65))
    .join('');
}

const ITEMS = [];
const ITEM_MAP = new Map();

function registerItem(item) {
  ITEMS.push(item);
  ITEM_MAP.set(item.id, item);
}

for (const tier of TIERS) {
  for (const armor of ARMOR_SLOTS) {
    registerItem({
      id: `${tier.id}_${armor.slot}`,
      name: `${tier.armorName} ${armor.label}`,
      category: 'armor',
      slot: armor.slot,
      tier: tier.id,
      price: tier.price,
      emoji: armor.emoji,
      tierEmoji: tier.emoji,
    });
  }
}

for (const tier of TIERS) {
  for (const tool of TOOL_SLOTS) {
    registerItem({
      id: `${tier.id}_${tool.slot}`,
      name: `${tier.toolName} ${tool.label}`,
      category: 'tools',
      slot: tool.slot,
      tier: tier.id,
      price: tier.price,
      emoji: tool.emoji,
      tierEmoji: tier.emoji,
    });
  }
}

registerItem({
  id: 'book',
  name: 'Book',
  category: 'book',
  slot: 'book',
  tier: 'special',
  price: 19000,
  emoji: '📖',
  tierEmoji: '✨',
});

for (const [code, name] of COUNTRIES) {
  registerItem({
    id: `flag_${code.toLowerCase()}`,
    name: `${name} Flag`,
    countryName: name,
    countryCode: code,
    category: 'flags',
    slot: 'flag',
    tier: 'flag',
    price: 100,
    emoji: codeToFlagEmoji(code),
    tierEmoji: '🌍',
  });
}

function getItemById(id) {
  return ITEM_MAP.get(id) || null;
}

function getItemsByCategory(category) {
  if (!category || category === 'all') return ITEMS;
  return ITEMS.filter((item) => item.category === category);
}

function searchFlags(query) {
  const q = String(query || '').trim().toLowerCase();
  const flags = getItemsByCategory('flags');
  if (!q) return flags;
  const exactCode = [];
  const nameMatches = [];
  for (const item of flags) {
    if (item.countryCode.toLowerCase() === q) {
      exactCode.push(item);
    } else if (item.countryName.toLowerCase().includes(q)) {
      nameMatches.push(item);
    }
  }
  return [...exactCode, ...nameMatches];
}

function formatMoney(amount) {
  const num = Number(amount || 0);
  const rounded = Math.round(num * 100) / 100;
  const hasCents = !Number.isInteger(rounded);
  return (
    '$' +
    rounded.toLocaleString('en-US', {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

function formatMoneyExact(cents) {
  return formatMoney((cents || 0) / 100);
}

module.exports = {
  TIERS,
  ARMOR_SLOTS,
  TOOL_SLOTS,
  EQUIP_SLOTS,
  COUNTRIES,
  ITEMS,
  getItemById,
  getItemsByCategory,
  searchFlags,
  formatMoney,
  formatMoneyExact,
};
