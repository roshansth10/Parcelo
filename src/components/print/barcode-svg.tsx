"use client";

import * as React from "react";
import JsBarcode from "jsbarcode";

export function BarcodeSvg({
  value,
  height = 54,
}: {
  value: string;
  height?: number;
}) {
  const svgRef = React.useRef<SVGSVGElement>(null);

  React.useEffect(() => {
    if (svgRef.current && value) {
      JsBarcode(svgRef.current, value, {
        format: "CODE128",
        width: 1.8,
        height,
        displayValue: true,
        fontSize: 13,
        font: "monospace",
        margin: 4,
      });
    }
  }, [value, height]);

  return <svg ref={svgRef} className="max-w-full" />;
}
