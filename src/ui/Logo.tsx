const LINE = "#31333D";
const FLOW = "#6E8CFF";
const PURPLE = "#B98CFF";
const PEAK = "#FF6B4A";

// Twelve bars around a circle, starting at the top: how far out each one reaches, and its colour.
const BARS = [
  { reach: 101, color: PEAK },
  { reach: 92, color: PEAK },
  { reach: 80, color: PURPLE },
  { reach: 67, color: FLOW },
  { reach: 60, color: FLOW },
  { reach: 56.5, color: FLOW },
  { reach: 55.5, color: FLOW },
  { reach: 56.5, color: FLOW },
  { reach: 60, color: FLOW },
  { reach: 67, color: FLOW },
  { reach: 80, color: PURPLE },
  { reach: 92, color: PEAK },
];

const SPIN_SECONDS = 1.8;
const STUCK_ON = 4; // the bar that stays lit on problem pages

interface Props {
  size?: number; // leave out to size it with CSS
  className?: string;
  look?: "colour" | "waiting" | "stuck"; // waiting lights the bars up in turn, stuck stops on one
  label?: string;
}

export function Logo({ size, className, look = "colour", label }: Props) {
  const accessibility = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return (
    <svg viewBox="-112 -112 224 224" width={size} height={size} className={className} {...accessibility}>
      <g strokeWidth="14" strokeLinecap="round">
        {BARS.map((bar, i) => (
          <line key={i} y1="-49" y2={-bar.reach} stroke={look === "colour" || (look === "stuck" && i === STUCK_ON) ? bar.color : LINE} transform={`rotate(${i * 30})`} />
        ))}
        {look === "waiting" &&
          BARS.map((bar, i) => (
            <line
              key={`lit-${i}`}
              className="logo-lit"
              y1="-49"
              y2={-bar.reach}
              stroke={bar.color}
              transform={`rotate(${i * 30})`}
              // A negative delay starts each bar partway through, so they light up one after another.
              style={{ animationDelay: `${(i / BARS.length - 1) * SPIN_SECONDS}s` }}
            />
          ))}
      </g>
    </svg>
  );
}
