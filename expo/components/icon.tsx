import { type SFSymbol, SymbolView } from "expo-symbols";

import { symbolProps } from "@/lib/symbols";

export function Icon({ name, size = 22, color }: { name: SFSymbol; size?: number; color: string }) {
  return <SymbolView {...symbolProps(name)} size={size} tintColor={color} style={{ width: size, height: size }} />;
}
