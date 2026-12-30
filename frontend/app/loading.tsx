import { WaveformLoader } from "@/components/WaveformLoader";

export default function Loading() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <WaveformLoader size="lg" />
    </div>
  );
}
