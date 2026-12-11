"use client";

import { sealGeometryFromCommit } from "@/lib/wots";

interface QuantumSealProps {
  sealCommit: string;
  spent?: boolean;
  size?: number;
  animate?: boolean;
}

export function QuantumSeal({
  sealCommit,
  spent = false,
  size = 76,
  animate = false,
}: QuantumSealProps) {
  const geom = sealGeometryFromCommit(sealCommit || "0x00");
  const cx = 50;
  const cy = 50;

  return (
    <div
      className={`inline-flex items-center gap-3 ${animate ? "animate-seal-stamp" : ""}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        aria-label={spent ? "Quantum seal spent" : "Quantum seal active"}
        className="shrink-0"
      >
        <circle
          cx={cx}
          cy={cy}
          r={46}
          fill={spent ? "var(--paper-elevated)" : "var(--clay)"}
          stroke={spent ? "var(--clay)" : "var(--paper)"}
          strokeWidth={spent ? "2" : "1.5"}
        />
        {geom.rings.map((r, i) => (
          <circle
            key={r}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={spent ? "var(--clay)" : "var(--paper)"}
            strokeOpacity={spent ? 0.65 : 0.85}
            strokeWidth={i === 1 ? "1.2" : "0.9"}
            strokeDasharray={i === 1 ? "3 3" : undefined}
          />
        ))}
        <g transform={`rotate(${geom.rotationDeg} ${cx} ${cy})`}>
          {Array.from({ length: geom.spokes }).map((_, idx) => {
            const angle = (idx * 360) / geom.spokes;
            const rad = (angle * Math.PI) / 180;
            // Round so server (Node) and browser trig agree to the last digit;
            // unrounded values differ in the final decimal and break hydration.
            const r3 = (n: number) => Math.round(n * 1000) / 1000;
            const x1 = r3(cx + Math.cos(rad) * 14);
            const y1 = r3(cy + Math.sin(rad) * 14);
            const x2 = r3(cx + Math.cos(rad) * 39);
            const y2 = r3(cy + Math.sin(rad) * 39);
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={spent ? "var(--clay)" : "var(--paper)"}
                strokeWidth="1.2"
                strokeOpacity={0.75}
              />
            );
          })}
        </g>
        <circle
          cx={cx}
          cy={cy}
          r={11}
          fill={spent ? "var(--paper)" : "var(--clay)"}
          stroke={spent ? "var(--clay)" : "var(--paper)"}
          strokeWidth="1.5"
        />
        <text
          x={cx}
          y={cy + 3}
          textAnchor="middle"
          fontSize="7"
          fontWeight="700"
          fontFamily="monospace"
          fill={spent ? "var(--clay)" : "var(--paper)"}
        >
          PQ
        </text>
      </svg>
    </div>
  );
}

export function SealStatusPill({ spent }: { spent: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-mono-hash uppercase tracking-wider"
      style={{
        backgroundColor: spent ? "var(--clay-soft)" : "var(--moss-soft)",
        color: spent ? "var(--clay)" : "var(--moss)",
        borderColor: spent ? "var(--clay)" : "var(--moss)",
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: spent ? "var(--clay)" : "var(--moss)" }}
      />
      {spent ? "SEAL USED · RECLAIMED" : "QUANTUM-SEALED · UNUSED"}
    </span>
  );
}
