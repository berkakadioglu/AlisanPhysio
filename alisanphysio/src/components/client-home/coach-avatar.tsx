/** Alişan beside his messages: the first letter of his name until there is a photo. */
import { BRAND } from "@/lib/brand";

export default function CoachAvatar({ photo, className = "size-[38px] text-[19px]" }: { photo?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`grid flex-none place-items-center overflow-hidden rounded-full bg-play-badge font-display font-extrabold leading-none text-play-badge-fg ${className}`}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small round picture of our own
        <img src={photo} alt="" className="size-full object-cover" />
      ) : (
        BRAND.trainerName.charAt(0)
      )}
    </span>
  );
}
