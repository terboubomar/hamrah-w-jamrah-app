import { useRouter } from "expo-router";
import { View } from "react-native";

import { BranchHeader, BranchStatus } from "@/components/branch-actions";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { branches } from "@/lib/branches";
import { chooseBranch, useMenu, useStore } from "@/lib/store";

// shortcut: every branch opens in full and shares one open/closed switch; add search, distance and short rows with the second branch.
export default function BranchesScreen() {
  const router = useRouter();
  const open = useMenu()?.settings.is_open ?? false;
  const { branch: chosen } = useStore();
  return (
    <Screen title="الفروع">
      {branches.map((branch) => (
        <View key={branch.id} className="rounded-card bg-card p-5">
          <BranchHeader branch={branch} status={<BranchStatus />} chosen={branch.id === chosen.id}>
            <Button
              className="min-h-[52px]"
              accessibilityLabel={`${open ? "اطلب من" : "اختر"} فرع ${branch.name}`}
              onPress={() => {
                chooseBranch(branch);
                router.dismissTo("/");
              }}
            >
              {open ? "اطلب من هذا الفرع" : "اختر هذا الفرع"}
            </Button>
          </BranchHeader>
        </View>
      ))}
    </Screen>
  );
}
