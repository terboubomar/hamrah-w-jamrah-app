import { Text as RNText, type TextProps as RNTextProps } from "react-native";

import { cn } from "@/lib/utils";

interface TextProps extends RNTextProps {
  variant?: "default" | "title" | "subtitle" | "caption";
}

const variantStyles = {
  default: "text-base text-foreground",
  title: "text-2xl font-bold text-foreground",
  subtitle: "text-lg font-semibold text-foreground",
  caption: "text-sm text-muted-foreground",
};

export function Text({ variant = "default", className, style, ...props }: TextProps) {
  const classes = cn(variantStyles[variant], className);
  // Each Cairo weight is its own font file, so the weight picks the family instead of a synthetic bold.
  const fontFamily = /\bfont-(semi)?bold\b/.test(classes) ? "Cairo_700Bold" : "Cairo_400Regular";
  return <RNText className={classes} style={[{ fontFamily, fontWeight: "normal" }, style]} {...props} />;
}
