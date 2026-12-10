import { MapPin } from 'lucide-react';
import { mediaUrl } from '@/hooks/useProductExtras';
import type { DeliveryProof } from '@/hooks/useInventory';

/** Proof of delivery taken on the phone: who received the goods, their signature, photos and where. */
export function DeliveryProofPanel({ proof }: { proof: DeliveryProof | null | undefined }) {
  if (!proof) return null;
  const when = new Date(proof.captured_at);
  const hasPlace = proof.latitude != null && proof.longitude != null;
  return (
    <section aria-label="Proof of delivery" className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Proof of delivery</p>
        <p className="text-xs text-muted-foreground">
          {Number.isNaN(when.getTime()) ? proof.captured_at : when.toLocaleString()}
          {proof.captured_by_name ? ` · by ${proof.captured_by_name}` : ''}
        </p>
      </div>
      <p className="text-sm">
        Received by <b>{proof.recipient_name}</b>{proof.recipient_phone ? ` (${proof.recipient_phone})` : ''}
      </p>
      {proof.notes && <p className="whitespace-pre-line text-xs text-muted-foreground">{proof.notes}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <figure className="space-y-1">
          <img src={mediaUrl(proof.signature_path)} alt={`Signature of ${proof.recipient_name}`} className="h-20 max-w-[240px] rounded border bg-white object-contain" />
          <figcaption className="text-[11px] text-muted-foreground">Signature</figcaption>
        </figure>
        {(proof.photo_paths ?? []).map((p, i) => (
          <a key={p} href={mediaUrl(p)} target="_blank" rel="noreferrer" title={`Open photo ${i + 1}`}>
            <img src={mediaUrl(p)} alt={`Delivery photo ${i + 1}`} className="h-20 w-20 rounded border object-cover" loading="lazy" />
          </a>
        ))}
      </div>
      {hasPlace && (
        <a className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline" target="_blank" rel="noreferrer"
          href={`https://www.openstreetmap.org/?mlat=${proof.latitude}&mlon=${proof.longitude}#map=17/${proof.latitude}/${proof.longitude}`}>
          <MapPin className="h-3.5 w-3.5" /> Where it was delivered
        </a>
      )}
    </section>
  );
}
