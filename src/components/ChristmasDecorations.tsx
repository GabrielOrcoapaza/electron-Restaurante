import { useMemo, type CSSProperties } from "react";
import { isChristmasSeason } from "../utils/isChristmasSeason";
import "./ChristmasDecorations.css";

const SNOWFLAKE_COUNT = 48;
const ORNAMENT_COUNT = 30;
const GARLAND_VIEW_WIDTH = 1000;
const ORNAMENT_COLORS = ["#dc2626", "#16a34a", "#eab308"] as const;

function mulberry32(seed: number) {
    return () => {
        let t = (seed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const ChristmasDecorations = () => {
    const active = isChristmasSeason();

    const snowflakes = useMemo(() => {
        const rand = mulberry32(20251214);
        return Array.from({ length: SNOWFLAKE_COUNT }, (_, i) => {
            const left = rand() * 100;
            const size = 10 + rand() * 14;
            const duration = 8 + rand() * 14;
            const delay = rand() * -duration;
            const drift = -60 + rand() * 120;
            const opacity = 0.35 + rand() * 0.55;
            return {
                id: i,
                left: `${left}%`,
                style: {
                    "--flake-size": `${size}px`,
                    "--flake-duration": `${duration}s`,
                    "--flake-delay": `${delay}s`,
                    "--flake-drift": `${drift}px`,
                    "--flake-opacity": opacity,
                } as CSSProperties,
            };
        });
    }, []);

    const ornaments = useMemo(() => {
        const rand = mulberry32(20251225);
        const margin = 28;
        const span = GARLAND_VIEW_WIDTH - margin * 2;
        return Array.from({ length: ORNAMENT_COUNT }, (_, i) => {
            const t = (i + 0.5) / ORNAMENT_COUNT;
            const x = margin + t * span;
            const waveY = 13 + Math.sin(t * Math.PI * 5) * 3;
            const stringLen = 9 + rand() * 5;
            const r = 5.2 + rand() * 1.2;
            const isStar = i === Math.floor(ORNAMENT_COUNT / 2);
            return {
                id: i,
                x,
                wireY: waveY,
                stringLen,
                r,
                ballY: waveY + stringLen + r,
                color: ORNAMENT_COLORS[i % ORNAMENT_COLORS.length],
                glowDelay: `${(i % 9) * 0.16}s`,
                swayDelay: `${(i % 7) * 0.22}s`,
                isStar,
            };
        });
    }, []);

    const leafClusters = useMemo(() => {
        const clusters: { id: number; x: number; y: number }[] = [];
        for (let x = 18; x < GARLAND_VIEW_WIDTH; x += 36) {
            const t = x / GARLAND_VIEW_WIDTH;
            const y = 5 + Math.sin(t * Math.PI * 5) * 2;
            clusters.push({ id: x, x, y });
        }
        return clusters;
    }, []);

    if (!active) return null;

    return (
        <>
            <div
                className="christmas-decorations"
                aria-hidden="true"
                role="presentation"
            >
                {snowflakes.map((flake) => (
                    <span
                        key={flake.id}
                        className="christmas-snowflake"
                        style={{ left: flake.left, ...flake.style }}
                    >
                        ❄
                    </span>
                ))}
            </div>
            <div className="christmas-garland" aria-hidden="true">
                <svg
                    className="christmas-garland-svg"
                    viewBox={`0 0 ${GARLAND_VIEW_WIDTH} 44`}
                    preserveAspectRatio="none"
                    role="presentation"
                >
                    <defs>
                        <linearGradient
                            id="christmas-vine"
                            x1="0%"
                            y1="0%"
                            x2="100%"
                            y2="0%"
                        >
                            <stop offset="0%" stopColor="#14532d" />
                            <stop offset="50%" stopColor="#15803d" />
                            <stop offset="100%" stopColor="#14532d" />
                        </linearGradient>
                        <filter
                            id="christmas-ornament-glow"
                            x="-80%"
                            y="-80%"
                            width="260%"
                            height="260%"
                        >
                            <feGaussianBlur
                                stdDeviation="1.8"
                                result="blur"
                            />
                            <feMerge>
                                <feMergeNode in="blur" />
                                <feMergeNode in="SourceGraphic" />
                            </feMerge>
                        </filter>
                    </defs>

                    <path
                        className="christmas-garland-vine"
                        d={`M 0 14 Q 50 6, 100 14 T 200 14 T 300 14 T 400 14 T 500 14 T 600 14 T 700 14 T 800 14 T 900 14 T ${GARLAND_VIEW_WIDTH} 14`}
                        fill="none"
                        stroke="url(#christmas-vine)"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                    />

                    {leafClusters.map((leaf) => (
                        <g
                            key={leaf.id}
                            className="christmas-garland-leaves"
                            transform={`translate(${leaf.x} ${leaf.y})`}
                        >
                            <ellipse
                                cx="0"
                                cy="0"
                                rx="9"
                                ry="5"
                                fill="#166534"
                                opacity="0.95"
                            />
                            <ellipse
                                cx="-5"
                                cy="2"
                                rx="6"
                                ry="4"
                                fill="#15803d"
                            />
                            <ellipse
                                cx="5"
                                cy="2"
                                rx="6"
                                ry="4"
                                fill="#22c55e"
                                opacity="0.85"
                            />
                        </g>
                    ))}

                    {ornaments.map((orn) => (
                        <g
                            key={orn.id}
                            className="christmas-ornament"
                            style={
                                {
                                    "--glow-delay": orn.glowDelay,
                                    "--sway-delay": orn.swayDelay,
                                } as CSSProperties
                            }
                        >
                            <line
                                x1={orn.x}
                                y1={orn.wireY}
                                x2={orn.x}
                                y2={orn.wireY + orn.stringLen}
                                className="christmas-ornament-string"
                            />
                            <rect
                                x={orn.x - 2.2}
                                y={orn.wireY + orn.stringLen - 1}
                                width="4.4"
                                height="2.2"
                                rx="0.6"
                                className="christmas-ornament-cap"
                            />
                            {orn.isStar ? (
                                <g
                                    className="christmas-ornament-ball christmas-ornament-star"
                                    transform={`translate(${orn.x} ${orn.ballY})`}
                                    filter="url(#christmas-ornament-glow)"
                                >
                                    <polygon
                                        points="0,-7 2,-2 7,-2 3,1 5,7 0,4 -5,7 -3,1 -7,-2 -2,-2"
                                        fill="#fde047"
                                        stroke="#ca8a04"
                                        strokeWidth="0.6"
                                    />
                                </g>
                            ) : (
                                <g
                                    className="christmas-ornament-ball"
                                    transform={`translate(${orn.x} ${orn.ballY})`}
                                    filter="url(#christmas-ornament-glow)"
                                >
                                    <circle r={orn.r} fill={orn.color} />
                                    <circle
                                        cx={-orn.r * 0.35}
                                        cy={-orn.r * 0.35}
                                        r={orn.r * 0.35}
                                        fill="white"
                                        opacity="0.35"
                                    />
                                </g>
                            )}
                        </g>
                    ))}
                </svg>
            </div>
            <div className="christmas-corner-tree" aria-hidden="true">
                🎄
            </div>
        </>
    );
};

export default ChristmasDecorations;