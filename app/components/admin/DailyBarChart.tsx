"use client";
import { useEffect, useRef } from "react";
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
} from "chart.js";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

export type Point = { date: string; count: number };

export default function DailyBarChart({
  points,
  label,
  sub,
}: {
  points: Point[];
  label: string;
  sub?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    chartRef.current?.destroy();

    // Canvas can't resolve CSS variables, so read the palette and font off the element.
    const css = getComputedStyle(canvas);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const family = css.fontFamily;
    const ink = token("--ink");
    const muted = token("--text-muted");

    const maxVal = Math.max(1, ...points.map((p) => p.count));

    const chart: Chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: points.map((p) => {
          // "YYYY-MM-DD" → "Jun 03"
          const [, m, d] = p.date.split("-");
          const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
          return `${months[Number(m) - 1]} ${d}`;
        }),
        datasets: [
          {
            label,
            data: points.map((p) => p.count),
            backgroundColor: token("--gold-head"),
            hoverBackgroundColor: ink,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 32,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 16, right: 4, bottom: 0, left: 0 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: ink,
            titleColor: token("--gold-light"),
            titleFont: { family, size: 12, weight: 600 },
            bodyColor: token("--white"),
            bodyFont: { family, size: 14, weight: 600 },
            padding: 10,
            cornerRadius: 12,
            displayColors: false,
            callbacks: {
              label: (ctx) => `${ctx.parsed.y}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: muted,
              font: { family, size: 12, weight: 500 },
              maxRotation: 0,
              autoSkipPadding: 8,
            },
          },
          y: {
            beginAtZero: true,
            suggestedMax: Math.ceil(maxVal * 1.2),
            grid: { color: "rgba(13, 13, 13, 0.07)" },
            border: { display: false },
            ticks: {
              color: muted,
              font: { family, size: 12 },
              precision: 0,
              stepSize: Math.max(1, Math.ceil(maxVal / 4)),
            },
          },
        },
      },
    });
    chartRef.current = chart;

    // Redraw once Inter has loaded; text already on the canvas keeps the fallback font.
    document.fonts.ready.then(() => {
      if (chartRef.current === chart) chart.update("none");
    });

    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, [points, label]);

  return (
    <div className="admin-chart-card">
      <div className="admin-chart-title">{label}</div>
      {sub && <div className="admin-chart-sub">{sub}</div>}
      <div className="admin-chart-canvas-wrap">
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
}
