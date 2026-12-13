import Image from 'next/image';

interface MapAttributionProps {
  /** 모바일은 조금 작게 */
  compact?: boolean;
}

/** VWorld 출처 표기(CI). 로고가 어두운 글자라 테마와 무관하게 밝은 바탕에 둔다. */
export default function MapAttribution({ compact = false }: MapAttributionProps) {
  return (
    <div className="rounded bg-white/90 px-1.5 py-1">
      <Image
        data-testid="vworld-ci"
        src="/images/v-world_ci.png"
        alt="v-world-ci"
        width={compact ? 93 : 100}
        height={compact ? 20 : 22}
      />
    </div>
  );
}
