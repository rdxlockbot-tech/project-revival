import { Heart } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  announcementLovesQuery,
  setAnnouncementLove,
  toggledLove,
  type LoveMap,
} from "@/lib/announcements";
import { cn } from "@/lib/utils";

/** Heart button with the total love count for one announcement. */
export function LoveButton({ announcementId }: { announcementId: string }) {
  const qc = useQueryClient();
  const key = announcementLovesQuery().queryKey;
  const { data, isError } = useQuery(announcementLovesQuery());
  const state = data?.[announcementId] ?? { loves: 0, mine: false };

  const mutation = useMutation({
    mutationFn: (loved: boolean) => setAnnouncementLove(announcementId, loved),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<LoveMap>(key);
      qc.setQueryData<LoveMap>(key, (old) => ({
        ...(old ?? {}),
        [announcementId]: toggledLove(old?.[announcementId]),
      }));
      return { previous };
    },
    onError: (_error, _loved, context) => {
      qc.setQueryData(key, context?.previous);
      toast.error("Reaction save nahi ho saka. Dobara try karein.");
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: key }),
  });

  // Reactions are not available on this backend yet: show nothing rather than a dead button.
  if (isError) return null;

  return (
    <button
      type="button"
      aria-pressed={state.mine}
      aria-label={state.mine ? "Remove love" : "Love this message"}
      disabled={mutation.isPending || !data}
      onClick={() => mutation.mutate(!state.mine)}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition active:scale-95",
        state.mine
          ? "border-rose-500/60 bg-rose-500/15 text-rose-400"
          : "border-border text-muted-foreground hover:border-rose-500/50 hover:text-rose-400",
      )}
    >
      <Heart className={cn("h-4 w-4", state.mine && "fill-current")} />
      <span className="font-medium tabular-nums">{state.loves.toLocaleString()}</span>
      <span>{state.mine ? "Loved" : "Love"}</span>
    </button>
  );
}
