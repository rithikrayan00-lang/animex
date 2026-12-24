import arcaneMageImg from '../assets/images/avatar_arcane_mage_1795860736496.jpg';
import cyberKunoichiImg from '../assets/images/avatar_cyber_kunoichi_1795860736745.jpg';
import mechaAceImg from '../assets/images/avatar_mecha_ace_1795860737377.jpg';
import roninFlameImg from '../assets/images/avatar_ronin_flame_1795860735264.jpg';
import shadowDetectiveImg from '../assets/images/avatar_shadow_detective_1795860737850.jpg';
import shrineMaidenImg from '../assets/images/avatar_shrine_maiden_1795860738524.jpg';

export interface CharacterAvatar {
  id: string;
  name: string;
  title: string;
  accentHex: string;
  src: string;
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const FROST_SWORDSMAN_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0B192C"/>
      <stop offset="100%" stop-color="#1A3A5F"/>
    </linearGradient>
    <linearGradient id="hair" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E0F4FF"/>
      <stop offset="55%" stop-color="#7CC6FE"/>
      <stop offset="100%" stop-color="#2D6A9F"/>
    </linearGradient>
    <linearGradient id="coat" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1E293B"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" fill="url(#bg)"/>
  <circle cx="48" cy="46" r="2.2" fill="#BAE6FD" opacity="0.8"/>
  <circle cx="210" cy="54" r="3" fill="#E0F2FE" opacity="0.7"/>
  <circle cx="195" cy="128" r="2" fill="#7DD3FC" opacity="0.6"/>
  <circle cx="34" cy="144" r="2.5" fill="#BAE6FD" opacity="0.5"/>
  <!-- Coat & High Collar -->
  <path d="M36 256 L62 192 L128 214 L194 192 L220 256 Z" fill="url(#coat)" stroke="#38BDF8" stroke-width="2"/>
  <path d="M74 176 L92 214 L128 224 L164 214 L182 176 L160 172 L128 194 L96 172 Z" fill="#0F172A" stroke="#7DD3FC" stroke-width="1.8"/>
  <path d="M108 164 L148 164 L144 196 L112 196 Z" fill="#E9C7B5"/>
  <path d="M108 172 Q128 182 148 172 L148 164 L108 164 Z" fill="#C99B84" opacity="0.55"/>
  <!-- Back Hair -->
  <path d="M68 134 L52 156 L78 152 L64 176 L92 162 L164 162 L192 176 L178 152 L204 156 L188 134 Z" fill="#2D6A9F"/>
  <!-- Face -->
  <path d="M84 96 Q84 154 128 172 Q172 154 172 96 Q172 56 128 56 Q84 56 84 96 Z" fill="#F6D8C8" stroke="#1E293B" stroke-width="2"/>
  <!-- Eyes -->
  <path d="M94 114 Q108 106 120 115" fill="none" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M136 115 Q148 106 162 114" fill="none" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
  <ellipse cx="107" cy="122" rx="8.5" ry="9" fill="#0EA5E9"/>
  <ellipse cx="149" cy="122" rx="8.5" ry="9" fill="#0EA5E9"/>
  <circle cx="107" cy="123" r="4.2" fill="#082F49"/>
  <circle cx="149" cy="123" r="4.2" fill="#082F49"/>
  <circle cx="104" cy="119" r="2.6" fill="#FFFFFF"/>
  <circle cx="146" cy="119" r="2.6" fill="#FFFFFF"/>
  <!-- Brows, Nose, Mouth -->
  <path d="M92 103 L121 109" stroke="#1E3A5F" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M164 103 L135 109" stroke="#1E3A5F" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M127 132 L125 140 L130 141" fill="none" stroke="#B68068" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M119 152 Q128 155 137 152" fill="none" stroke="#8C5343" stroke-width="2" stroke-linecap="round"/>
  <!-- Spiky Frost Bangs -->
  <path d="M62 118 Q64 46 128 34 Q192 46 194 118 L180 96 L176 128 L162 88 L148 124 L134 80 L122 126 L108 82 L94 122 L80 92 Z" fill="url(#hair)" stroke="#1E3A5F" stroke-width="2" stroke-linejoin="round"/>
  <path d="M96 52 L114 30 L128 48 L146 28 L158 50" fill="url(#hair)" stroke="#1E3A5F" stroke-width="1.8" stroke-linejoin="round"/>
</svg>
`);

const STARLIGHT_IDOL_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#22103B"/>
      <stop offset="100%" stop-color="#4A1D6E"/>
    </linearGradient>
    <linearGradient id="lhair" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F5D0FE"/>
      <stop offset="55%" stop-color="#C084FC"/>
      <stop offset="100%" stop-color="#7E22CE"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" fill="url(#bg2)"/>
  <circle cx="40" cy="48" r="14" fill="#F472B6" opacity="0.22"/>
  <circle cx="216" cy="52" r="18" fill="#38BDF8" opacity="0.2"/>
  <path d="M44 74 L48 82 L56 86 L48 90 L44 98 L40 90 L32 86 L40 82 Z" fill="#FDE047"/>
  <path d="M212 124 L215 130 L221 133 L215 136 L212 142 L209 136 L203 133 L209 130 Z" fill="#FDE047"/>
  <!-- Twintails -->
  <path d="M74 96 Q34 114 32 192 Q48 214 68 202 Q64 148 84 126 Z" fill="url(#lhair)" stroke="#3B0764" stroke-width="2"/>
  <path d="M182 96 Q222 114 224 192 Q208 214 188 202 Q192 148 172 126 Z" fill="url(#lhair)" stroke="#3B0764" stroke-width="2"/>
  <!-- Stage Jacket & Ribbon -->
  <path d="M48 256 L78 194 L128 208 L178 194 L208 256 Z" fill="#1E1B4B" stroke="#F472B6" stroke-width="2"/>
  <path d="M98 188 L128 228 L158 188 L142 180 L128 196 L114 180 Z" fill="#FFFFFF"/>
  <path d="M114 196 L128 208 L142 196 L136 218 L128 212 L120 218 Z" fill="#EC4899"/>
  <path d="M114 164 L142 164 L140 190 L116 190 Z" fill="#F9DDD0"/>
  <!-- Face -->
  <path d="M84 96 Q84 156 128 170 Q172 156 172 96 Q172 56 128 56 Q84 56 84 96 Z" fill="#FFE5D9" stroke="#3B0764" stroke-width="2"/>
  <ellipse cx="98" cy="136" rx="8" ry="4" fill="#FB7185" opacity="0.4"/>
  <ellipse cx="158" cy="136" rx="8" ry="4" fill="#FB7185" opacity="0.4"/>
  <!-- Big Idol Eyes -->
  <ellipse cx="106" cy="120" rx="10" ry="12" fill="#A855F7"/>
  <ellipse cx="150" cy="120" rx="10" ry="12" fill="#A855F7"/>
  <circle cx="106" cy="121" r="5" fill="#2E1065"/>
  <circle cx="150" cy="121" r="5" fill="#2E1065"/>
  <circle cx="102" cy="116" r="3.2" fill="#FFFFFF"/>
  <circle cx="146" cy="116" r="3.2" fill="#FFFFFF"/>
  <circle cx="110" cy="126" r="1.8" fill="#FDE047"/>
  <circle cx="154" cy="126" r="1.8" fill="#FDE047"/>
  <path d="M93 111 Q106 104 118 112" fill="none" stroke="#2E1065" stroke-width="3" stroke-linecap="round"/>
  <path d="M138 112 Q150 104 163 111" fill="none" stroke="#2E1065" stroke-width="3" stroke-linecap="round"/>
  <path d="M120 148 Q128 156 136 148" fill="none" stroke="#9D174D" stroke-width="2.2" stroke-linecap="round"/>
  <!-- Hair Crown & Bangs -->
  <path d="M74 128 Q74 44 128 40 Q182 44 182 128 L170 98 L160 124 L148 86 L134 116 L124 82 L112 118 L98 88 L88 122 Z" fill="url(#lhair)" stroke="#3B0764" stroke-width="2" stroke-linejoin="round"/>
  <!-- Star Clips -->
  <path d="M84 82 L88 90 L96 92 L89 97 L91 105 L84 101 L77 105 L79 97 L72 92 L80 90 Z" fill="#FACC15" stroke="#854D0E" stroke-width="1"/>
  <path d="M172 82 L176 90 L184 92 L177 97 L179 105 L172 101 L165 105 L167 97 L160 92 L168 90 Z" fill="#FACC15" stroke="#854D0E" stroke-width="1"/>
</svg>
`);

const CRIMSON_ALCHEMIST_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1E0B0F"/>
      <stop offset="100%" stop-color="#4A121C"/>
    </linearGradient>
    <linearGradient id="goldhair" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FEF08A"/>
      <stop offset="60%" stop-color="#EAB308"/>
      <stop offset="100%" stop-color="#A16207"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" fill="url(#bg3)"/>
  <circle cx="128" cy="112" r="88" fill="none" stroke="#F59E0B" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.35"/>
  <!-- Crimson Cloak -->
  <path d="M36 256 L66 184 L128 212 L190 184 L220 256 Z" fill="#991B1B" stroke="#F59E0B" stroke-width="2"/>
  <path d="M84 182 L128 232 L172 182 L152 174 L128 198 L104 174 Z" fill="#18181B" stroke="#FBBF24" stroke-width="1.5"/>
  <circle cx="128" cy="212" r="7" fill="#38BDF8" stroke="#FDE047" stroke-width="2"/>
  <path d="M110 164 L146 164 L144 192 L112 192 Z" fill="#ECC9B4"/>
  <!-- Face -->
  <path d="M86 96 Q86 154 128 170 Q170 154 170 96 Q170 56 128 56 Q86 56 86 96 Z" fill="#F5D5C1" stroke="#451A03" stroke-width="2"/>
  <!-- Gold Eyes -->
  <ellipse cx="107" cy="120" rx="8.5" ry="9" fill="#F59E0B"/>
  <ellipse cx="149" cy="120" rx="8.5" ry="9" fill="#F59E0B"/>
  <circle cx="107" cy="120" r="4" fill="#451A03"/>
  <circle cx="149" cy="120" r="4" fill="#451A03"/>
  <circle cx="104" cy="116" r="2.5" fill="#FFFFFF"/>
  <circle cx="146" cy="116" r="2.5" fill="#FFFFFF"/>
  <path d="M94 111 L120 115" stroke="#451A03" stroke-width="3" stroke-linecap="round"/>
  <path d="M162 111 L136 115" stroke="#451A03" stroke-width="3" stroke-linecap="round"/>
  <path d="M118 148 Q128 153 139 146" fill="none" stroke="#78350F" stroke-width="2.2" stroke-linecap="round"/>
  <!-- Golden Hair & Side Braid -->
  <path d="M70 128 Q68 46 128 38 Q188 46 186 128 L174 92 L160 122 L144 84 L128 118 L112 84 L96 122 L82 92 Z" fill="url(#goldhair)" stroke="#451A03" stroke-width="2" stroke-linejoin="round"/>
  <path d="M122 40 L128 16 L136 40 Z" fill="url(#goldhair)" stroke="#451A03" stroke-width="1.6"/>
</svg>
`);

const EMERALD_ARCHER_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg4" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#06281E"/>
      <stop offset="100%" stop-color="#0F4C3A"/>
    </linearGradient>
    <linearGradient id="ghair" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#A7F3D0"/>
      <stop offset="55%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#065F46"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" fill="url(#bg4)"/>
  <circle cx="54" cy="64" r="3" fill="#6EE7B7" opacity="0.7"/>
  <circle cx="204" cy="76" r="2.5" fill="#A7F3D0" opacity="0.75"/>
  <circle cx="192" cy="176" r="3.5" fill="#34D399" opacity="0.45"/>
  <!-- Forest Cloak -->
  <path d="M36 256 L66 188 L128 214 L190 188 L220 256 Z" fill="#14532D" stroke="#34D399" stroke-width="2"/>
  <path d="M78 184 Q128 216 178 184 L162 174 Q128 194 94 174 Z" fill="#1F2937" stroke="#A7F3D0" stroke-width="1.4"/>
  <path d="M112 164 L144 164 L142 188 L114 188 Z" fill="#F2D1BE"/>
  <!-- Pointed Spirit Ears -->
  <path d="M84 114 L60 104 L82 128 Z" fill="#F2D1BE" stroke="#064E3B" stroke-width="1.8"/>
  <path d="M172 114 L196 104 L174 128 Z" fill="#F2D1BE" stroke="#064E3B" stroke-width="1.8"/>
  <!-- Face -->
  <path d="M86 96 Q86 154 128 168 Q170 154 170 96 Q170 56 128 56 Q86 56 86 96 Z" fill="#F9DEC9" stroke="#064E3B" stroke-width="2"/>
  <!-- Amber-Green Eyes -->
  <ellipse cx="107" cy="120" rx="8.5" ry="9.5" fill="#34D399"/>
  <ellipse cx="149" cy="120" rx="8.5" ry="9.5" fill="#34D399"/>
  <circle cx="107" cy="121" r="4.2" fill="#022C22"/>
  <circle cx="149" cy="121" r="4.2" fill="#022C22"/>
  <circle cx="104" cy="117" r="2.6" fill="#FFFFFF"/>
  <circle cx="146" cy="117" r="2.6" fill="#FFFFFF"/>
  <path d="M94 110 Q107 104 119 112" fill="none" stroke="#064E3B" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M137 112 Q149 104 162 110" fill="none" stroke="#064E3B" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M120 148 Q128 153 136 148" fill="none" stroke="#7F4F3E" stroke-width="2" stroke-linecap="round"/>
  <!-- Flowing Emerald Hair -->
  <path d="M72 136 Q68 46 128 38 Q188 46 184 136 L172 98 L160 124 L144 82 L128 118 L112 82 L96 124 L84 98 Z" fill="url(#ghair)" stroke="#064E3B" stroke-width="2" stroke-linejoin="round"/>
  <!-- Leaf Brooch -->
  <path d="M128 190 Q138 194 128 206 Q118 194 128 190 Z" fill="#34D399" stroke="#ECFDF5" stroke-width="1.2"/>
</svg>
`);

export const CHARACTER_AVATARS: CharacterAvatar[] = [
  {
    id: 'ronin-flame',
    name: 'Kuro',
    title: 'Flame Ronin',
    accentHex: '#F97316',
    src: roninFlameImg,
  },
  {
    id: 'shrine-maiden',
    name: 'Akane',
    title: 'Kitsune Maiden',
    accentHex: '#FB7185',
    src: shrineMaidenImg,
  },
  {
    id: 'cyber-kunoichi',
    name: 'Yuna',
    title: 'Cyber Kunoichi',
    accentHex: '#38BDF8',
    src: cyberKunoichiImg,
  },
  {
    id: 'arcane-mage',
    name: 'Elira',
    title: 'Arcane Elf',
    accentHex: '#818CF8',
    src: arcaneMageImg,
  },
  {
    id: 'mecha-ace',
    name: 'Kai',
    title: 'Mecha Ace',
    accentHex: '#8B5CF6',
    src: mechaAceImg,
  },
  {
    id: 'shadow-detective',
    name: 'Renji',
    title: 'Shadow Sleuth',
    accentHex: '#FBBF24',
    src: shadowDetectiveImg,
  },
  {
    id: 'frost-swordsman',
    name: 'Haru',
    title: 'Frost Blade',
    accentHex: '#38BDF8',
    src: FROST_SWORDSMAN_SVG,
  },
  {
    id: 'starlight-idol',
    name: 'Mina',
    title: 'Starlight Idol',
    accentHex: '#C084FC',
    src: STARLIGHT_IDOL_SVG,
  },
  {
    id: 'crimson-alchemist',
    name: 'Edric',
    title: 'Rune Alchemist',
    accentHex: '#F59E0B',
    src: CRIMSON_ALCHEMIST_SVG,
  },
  {
    id: 'emerald-archer',
    name: 'Sora',
    title: 'Spirit Archer',
    accentHex: '#34D399',
    src: EMERALD_ARCHER_SVG,
  },
];

const LEGACY_AVATAR_MAP: Record<string, string> = {
  sakura: 'shrine-maiden',
  blade: 'ronin-flame',
  orbital: 'mecha-ace',
  matcha: 'emerald-archer',
  chronos: 'shadow-detective',
};

export function getCharacterAvatar(avatarKey?: string): CharacterAvatar {
  const normalized = avatarKey ? LEGACY_AVATAR_MAP[avatarKey] || avatarKey : 'shrine-maiden';
  return (
    CHARACTER_AVATARS.find((av) => av.id === normalized) || CHARACTER_AVATARS[1]
  );
}
