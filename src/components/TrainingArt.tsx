type Kind = 'upper' | 'lower' | 'full' | 'finish' | 'swim' | 'walk';

const ink = '#33392d';
const paper = '#f6efda';
const oat = '#d8cfb7';
const sage = '#b6c6a5';
const moss = '#78896d';
const clay = '#d39982';
const rust = '#ac7057';
const brass = '#e6be6f';

function Glint({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M0 -15Q1 -3 12 -1Q1 1 0 15Q-2 2 -12 0Q-2 -2 0 -15Z" fill={paper} strokeWidth="1.8" />
    </g>
  );
}

function Plate({ x, size, rim = false }: { x: number; size: number; rim?: boolean }) {
  const shade = rim ? oat : moss;
  return (
    <g transform={`translate(${x} 100) scale(${size})`} strokeWidth={2.4 / size}>
      <path d="M0 -57L24 -57C57 -57 59 57 24 57L0 57Z" fill={rim ? paper : sage} />
      <path d="M19 16Q27 19 48 15C46 41 37 57 24 57H0Z" stroke="none" fill={shade} />
      <path d="M16 -44L32 -44M20 -38H30" stroke={paper} strokeWidth="3" />
      <path d="M23 27l9 -6m-10 14 14 -9m-18 20 17 -12m-16 18 11 -8" strokeWidth="1.6" opacity=".75" />
      <path d="M0 -57L24 -57C57 -57 59 57 24 57L0 57Z" />
      <path d="M-1 -57C34 -57 33 58 0 57C-34 56 -35 -55 -1 -57Z" fill={rim ? paper : '#cbd5b5'} />
      <path d="M-17 -24Q-11 -57 3 -49M-19 -14L-19 -8" stroke={rim ? '#fffef7' : paper} strokeWidth="3" />
      <path
        d="M8 -46C24 -33 22 42 1 48M-6 46L-10 41"
        strokeWidth="1.6"
        stroke={rim ? '#968a6d' : '#697c62'}
      />
    </g>
  );
}

function Dumbbell() {
  return (
    <>
      <Glint x={74} y={43} />
      <Glint x={225} y={153} size={0.86} />
      <path d="M99 52l.5-12m-6 6 12-.6m91 118 .4 13m-6-7 12 .4" strokeWidth="1.7" />
      <g transform="rotate(-21 150 100)">
        <path d="M252 87H269C280 87 279 113 269 113H252Z" fill={oat} />
        <Plate x={238} size={0.67} rim />
        <Plate x={207} size={0.93} />
        <path d="M87 88L204 88C212 88 212 112 204 112H87Z" fill={paper} />
        <path d="M88 103Q138 106 209 103Q208 112 204 112H88Z" fill={oat} stroke="none" />
        <path d="M89 112H204M173 89Q179 99 173 111M124 89Q130 99 124 111" strokeWidth="1.9" />
        <g strokeWidth="1.12" opacity=".8">
          {Array.from({ length: 5 }, (_, i) => (
            <path key={i} transform={`translate(${130 + i * 8} 0)`} d="M0 91l8 18M-1 109l8-18" />
          ))}
        </g>
        <path d="M186 88C194 87 194 113 186 113L196 114C205 114 205 86 196 86Z" fill={brass} />
        <path d="M110 86C119 86 119 114 110 114L98 113V87Z" fill={brass} />
        <Plate x={65} size={1.03} />
        <Plate x={39} size={0.78} rim />
        <path d="M23 84L37 84C48 84 48 116 37 116H23Z" fill={brass} />
        <ellipse cx="23" cy="100" rx="8" ry="16" fill={paper} />
        <ellipse cx="22" cy="100" rx="3" ry="7" fill={ink} stroke="none" />
        <path d="M118 93h4m58 0h4" stroke={oat} strokeWidth="2" />
      </g>
    </>
  );
}

function Kettlebell() {
  return (
    <>
      <Glint x={58} y={87} size={0.8} />
      <Glint x={234} y={64} />
      <path d="M224 158l12 7m-16 1 7 8M80 55l-14-3m18-5-7-10" />
      <g transform="rotate(8 150 103)" strokeWidth="3">
        <path
          d="M112 103C65 54 77 15 148 15C221 14 235 51 187 104L171 92C203 51 193 37 149 37C108 36 94 51 129 92Z"
          fill={paper}
        />
        <path
          d="M110 83Q90 58 107 42Q121 29 160 31Q137 33 117 43Q102 54 118 81ZM164 18Q212 18 215 52Q210 79 197 84Q220 32 164 18Z"
          fill={oat}
          stroke="none"
        />
        <path d="M127 17L132 35M135 16L140 34M169 16L165 36M177 17L173 36" strokeWidth="1.65" />
        <path d="M87 99C115 57 186 54 216 103Q238 148 195 179L110 181C76 168 67 127 87 99Z" fill={clay} />
        <path
          d="M80 141Q103 172 158 168C203 165 212 127 205 92Q247 141 195 179L111 181Q88 166 80 141Z"
          fill={rust}
          stroke="none"
        />
        <path d="M87 99C115 57 186 54 216 103Q238 148 195 179L110 181C76 168 67 127 87 99Z" />
        <path d="M93 110Q104 86 138 79M90 122L91 118" stroke={paper} strokeWidth="4" />
        <path d="M195 162l14-11m-26 14 17-13m-28 15 15-12" strokeWidth="1.6" />
        <circle cx="141" cy="122" r="29" fill={paper} />
        <path
          d="M141 101L147 116L160 122L147 128L141 143L134 127L122 122L135 116Z"
          fill={brass}
          strokeWidth="2.3"
        />
      </g>
    </>
  );
}

function Rope() {
  const loop = [
    'M61 100C22 59 73 13 136 32C202 52 244 174 158 175',
    'M158 175C61 177 80 38 186 26C269 17 288 80 222 120',
  ];
  return (
    <>
      <Glint x={150} y={91} size={1.28} />
      <Glint x={212} y={61} size={0.64} />
      <g transform="rotate(-9 150 100)">
        {loop.map((line) => (
          <g key={line}>
            <path d={line} strokeWidth="10" />
            <path d={line} strokeWidth="5" stroke={paper} />
          </g>
        ))}
        <path d="M149 174.8L167 174.5" stroke={paper} strokeWidth="5" />
        {[0, 1].map((i) => (
          <g key={i} transform={i ? 'translate(222 119) rotate(38)' : 'translate(60 98) rotate(-28)'}>
            <rect x="-7" y="-4" width="14" height="19" rx="5" fill={brass} />
            <path d="M-11 13Q0 8 11 13L15 66C17 79 -18 80 -15 66Z" fill={i ? clay : sage} />
            <path
              d="M7 14L10 63L-15 68Q-15 78 3 76Q19 74 14 60L11 14Z"
              fill={i ? rust : moss}
              stroke="none"
            />
            <path d="M-11 13Q0 8 11 13L15 66C17 79 -18 80 -15 66Z" />
            <path d="M-11 24Q1 28 12 24M-14 59Q1 64 14 59" />
            <path d="M-6 32L-7 51" stroke={paper} strokeWidth="3" />
          </g>
        ))}
      </g>
    </>
  );
}

function Medal() {
  return (
    <>
      <Glint x={58} y={103} size={0.9} />
      <Glint x={239} y={87} />
      <path d="M86 53l-13-6m18-2-4-12M219 151l11 2m-14 7 6 7" />
      <g transform="rotate(-11 150 100)" strokeWidth="3">
        <path d="M96 14H134L169 79H130Z" fill={clay} />
        <path d="M105 15L139 78M126 15L160 77" stroke={paper} strokeWidth="3" />
        <path d="M164 14H205L170 79H130Z" fill={sage} />
        <path d="M173 16L140 78M196 16L164 77" stroke={paper} strokeWidth="3" />
        <rect x="126" y="70" width="47" height="28" rx="8" fill="none" stroke={ink} strokeWidth="9" />
        <rect x="126" y="70" width="47" height="28" rx="8" fill="none" stroke={brass} strokeWidth="4" />
        <circle cx="152" cy="132" r="52" fill="#b78d51" />
        <path d="M150 79C219 82 214 180 148 180C76 181 82 75 150 79Z" fill={brass} />
        <path d="M105 112Q112 93 135 88M103 120l-.6 5" stroke={paper} strokeWidth="3.5" />
        <circle cx="148" cy="129" r="36" fill={paper} strokeWidth="2" />
        <path d="M125 129L133 122L143 131L163 109L172 117L143 149Z" fill={moss} />
      </g>
    </>
  );
}

function Goggles() {
  return (
    <>
      <Glint x={246} y={29} size={0.86} />
      <path
        d="M52 166q14 -11 28 0t28 0t28 0t28 0t28 0t28 0t28 0M82 180q14-10 28 0t28 0m39 0q14-10 28 0"
        stroke="#6a816c"
        strokeWidth="3.5"
      />
      <g transform="rotate(-10 150 100)" strokeWidth="3">
        <path d="M40 85C53 10 224 -15 258 92L243 97C216 13 87 31 56 91Z" fill={clay} />
        <path d="M48 84C61 18 222 -1 251 94" stroke={paper} strokeWidth="2" />
        <path
          d="M37 80Q55 80 62 88H131Q151 75 171 88L237 84L262 83L262 105L235 108L169 111Q151 93 131 111L40 104Z"
          fill={paper}
        />
        {[0, 1].map((i) => (
          <g key={i} transform={i ? 'translate(300 0) scale(-1 1)' : ''}>
            <rect x="28" y="76" width="17" height="33" rx="5" fill={brass} />
            <path d="M43 87C52 66 106 69 132 86Q145 95 133 118C114 153 44 149 43 87Z" fill={sage} />
            <path d="M55 92C65 76 108 80 124 94Q131 104 120 118C102 139 53 133 55 92Z" fill="#78958b" />
            <path d="M71 116l22-27m-10 33 25-30" strokeWidth="5" stroke={paper} />
          </g>
        ))}
      </g>
    </>
  );
}

function Sneaker() {
  return (
    <>
      <Glint x={218} y={45} />
      <path d="M17 85H48M30 97H44M52 42h20m-10-10v20" strokeWidth="2.6" />
      <g transform="rotate(-11 150 105)" strokeWidth="3">
        <path
          d="M48 106L62 57Q65 48 75 53Q97 70 117 64L137 36Q146 27 155 43L182 79L213 103C237 118 268 120 267 153H39Z"
          fill={paper}
        />
        <path d="M118 65Q131 80 151 98L172 98L194 103L175 73L153 39Q146 27 137 39Z" fill={sage} />
        <path d="M62 58L82 74L103 77L93 100Q73 120 41 123L47 106Z" fill={clay} />
        <path d="M41 122Q68 118 95 99L109 102L89 139L39 138Z" fill={sage} />
        <path d="M184 142Q195 108 216 105Q257 120 264 138Z" fill={oat} />
        <path d="M35 137Q182 146 264 134Q277 139 265 158Q174 170 39 159Q30 155 35 137Z" fill={brass} />
        <path d="M55 145L102 148M210 147L253 144" stroke={paper} strokeWidth="3" />
        <path d="M116 112l22 1 13-10-10 20-30-2Z" fill={moss} />
        <g strokeWidth="2.4">
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={`translate(${134 + 11 * i} ${58 + 12 * i})`}>
              <circle r="5" fill={ink} />
              <path d="M0 0L19 -10" strokeWidth="8" />
              <path d="M0 0L19 -10" strokeWidth="3.8" stroke={paper} />
            </g>
          ))}
        </g>
      </g>
    </>
  );
}

const art = { upper: Dumbbell, lower: Kettlebell, full: Rope, finish: Medal, swim: Goggles, walk: Sneaker };

export function GymArt({ kind, className }: { kind: Kind; className?: string }) {
  const Drawing = art[kind];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      viewBox="0 0 300 200"
      fill="none"
      stroke={ink}
      strokeWidth="2.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <Drawing />
    </svg>
  );
}

// The drawing is decorative. Original titles, targets and measurements stay untouched.
export function workoutKind(title: string): Exclude<Kind, 'finish'> {
  if (/\b(swim\w*|pool|aquatics)\b/i.test(title)) return 'swim';
  if (/\b(walk\w*|hik\w+|run\w*|jog\w*|treadmill)\b/i.test(title)) return 'walk';
  if (/\b(leg\w*|lower|squat\w*|glutes?)\b/i.test(title)) return 'lower';
  if (/\b(full|cardio|jump\w*|circuit\w*|conditioning)\b/i.test(title)) return 'full';
  return 'upper';
}

export function Print({ kind, date, code }: { kind: Kind; date?: string; code?: string }) {
  const stamp = date ? new Date(date + 'T00:00:00Z') : null;
  const year = stamp?.getUTCFullYear().toString().slice(-2);
  const month = stamp?.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' }).toUpperCase();
  return (
    <div className={'tg-print tg-' + kind} aria-hidden="true">
      <div className="tg-paper">
        <div className="tg-imprint">
          <span>worth</span>
          <span>{stamp ? month + ' ' + year : 'GYM'}</span>
        </div>
        <GymArt kind={kind} className="tg-art" />
        <div className="tg-stub">
          <i />
          {code || (date ? date.slice(5).replace('-', ' · ') : 'W')}
        </div>
      </div>
    </div>
  );
}

export function Thumb({ kind }: { kind: Kind }) {
  return (
    <span className={'tg-thumb tg-' + kind} aria-hidden="true">
      <GymArt kind={kind} />
    </span>
  );
}

export function Segments({ total, done }: { total: number; done: number }) {
  if (!total) return null;
  return (
    <div className="tg-meter" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-on={i < done} />
      ))}
    </div>
  );
}
