import React from "react";
export function toggle<T>(xs: T[], x: T) {
  return xs.includes(x) ? xs.filter((v) => v !== x) : [...xs, x];
}
export function Picker({
  label,
  value,
  change,
  items,
}: {
  label: string;
  value: string;
  change: (id: string) => void;
  items: { id: string; name: string }[];
}) {
  return (
    <label>
      {label}{" "}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {items.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}
