import type { ColorValue } from "react-native";
import Svg, { Text } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedText = withUniwind(Text);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 99 / 32;
  return (
    <Svg
      accessibilityLabel="Tempo"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="0 0 99 32"
    >
      <ThemedText
        x="0"
        y="25"
        fontSize={30}
        fontWeight="700"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      >
        Tempo
      </ThemedText>
    </Svg>
  );
}
