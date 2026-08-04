import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleProp, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { StatusKey } from "../constants/status";

type AnimationKind = "none" | "pulse" | "spin" | "alert";

function animationForStatus(status: StatusKey): AnimationKind {
   switch (status) {
      case "SYNCING":
         return "spin";
      case "PENDING_SYNC":
      case "PENDING":
      case "PARTIAL":
      case "OUT_FOR_DELIVERY":
      case "PARTIALLY_OUT_FOR_DELIVERY":
      case "IN_TRANSIT":
      case "PARTIALLY_IN_TRANSIT":
         return "pulse";
      case "ERROR":
      case "FAILED_DELIVERY":
      case "CUSTOMS_HOLD":
      case "CANCELLED":
         return "alert";
      default:
         return "none";
   }
}

interface AnimatedStatusIconProps {
   icon: string;
   color: string;
   status: StatusKey;
   size?: number;
   style?: StyleProp<ViewStyle>;
}

export function AnimatedStatusIcon({
   icon,
   color,
   status,
   size = 22,
   style,
}: AnimatedStatusIconProps): React.JSX.Element {
   const spin = useRef(new Animated.Value(0)).current;
   const scale = useRef(new Animated.Value(1)).current;
   const kind = animationForStatus(status);

   useEffect(() => {
      spin.stopAnimation();
      scale.stopAnimation();
      spin.setValue(0);
      scale.setValue(1);

      let loop: Animated.CompositeAnimation | null = null;

      if (kind === "spin") {
         loop = Animated.loop(
            Animated.timing(spin, {
               toValue: 1,
               duration: 1100,
               easing: Easing.linear,
               useNativeDriver: true,
            }),
         );
      } else if (kind === "pulse") {
         loop = Animated.loop(
            Animated.sequence([
               Animated.timing(scale, { toValue: 1.14, duration: 650, useNativeDriver: true }),
               Animated.timing(scale, { toValue: 1, duration: 650, useNativeDriver: true }),
            ]),
         );
      } else if (kind === "alert") {
         loop = Animated.loop(
            Animated.sequence([
               Animated.timing(scale, { toValue: 1.18, duration: 350, useNativeDriver: true }),
               Animated.timing(scale, { toValue: 1, duration: 350, useNativeDriver: true }),
               Animated.delay(700),
            ]),
         );
      }

      loop?.start();
      return () => loop?.stop();
   }, [kind, scale, spin]);

   const rotate = spin.interpolate({
      inputRange: [0, 1],
      outputRange: ["0deg", "360deg"],
   });

   const transforms =
      kind === "spin"
         ? [{ rotate }, { scale }]
         : kind === "none"
           ? []
           : [{ scale }];

   return (
      <Animated.View
         style={[style, transforms.length > 0 ? { transform: transforms } : undefined]}
         accessibilityLabel={status.replace(/_/g, " ")}
      >
         <Ionicons name={icon as any} size={size} color={color} />
      </Animated.View>
   );
}
