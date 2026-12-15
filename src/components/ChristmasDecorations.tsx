import { useMemo, type CSSProperties } from "react";
import { isChristmasSeason } from "../utils/isChristmasSeason";
import "./ChristmasDecorations.css";

const SNOWFLAKE_COUNT = 48;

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
            <div className="christmas-corner-tree" aria-hidden="true">
                🎄
            </div>
        </>
    );
};

export default ChristmasDecorations;