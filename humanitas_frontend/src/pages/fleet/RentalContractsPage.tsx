import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { useRentalContracts, type RentalContract } from '@/hooks/useFleet';
import { Loader2, FileText, Check, X } from 'lucide-react';

export default function RentalContractsPage() {
  const navigate = useNavigate();
  const { data: contracts, isLoading, isError } = useRentalContracts();

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1200px] mx-auto">
      <div>
        <h1 className="text-lg font-bold">Rental Contracts</h1>
        <p className="text-xs text-muted-foreground">Signed contracts for vehicle rentals</p>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {isError && (
        <div className="text-center py-12 text-sm text-destructive">
          Failed to load contracts. Please try again.
        </div>
      )}

      {!isLoading && !isError && (!contracts || contracts.length === 0) && (
        <div className="text-center py-16">
          <FileText className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No rental contracts found</p>
        </div>
      )}

      {!isLoading && !isError && contracts && contracts.length > 0 && (
        <div className="border rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left p-2.5 font-medium">Contract #</th>
                <th className="text-left p-2.5 font-medium">Booking</th>
                <th className="text-left p-2.5 font-medium">Deposit</th>
                <th className="text-left p-2.5 font-medium">Deposit Status</th>
                <th className="text-left p-2.5 font-medium">Licence Verified</th>
                <th className="text-left p-2.5 font-medium hidden lg:table-cell">Terms</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c: RentalContract) => {
                const extra = c as unknown as Record<string, unknown>;
                const contractNumber = (extra.contract_number ?? c.id.slice(0, 8)) as string;
                const depositAmount = c.deposit_amount;
                const depositStatus = (extra.deposit_status ?? '-') as string;
                const licenceVerified = c.driver_licence_verified;

                return (
                  <tr
                    key={c.id}
                    className="border-b hover:bg-muted/30 cursor-pointer transition-colors"
                    onClick={() => navigate(`/fleet/rental/bookings/${c.booking_id}`)}
                  >
                    <td className="p-2.5 font-mono text-xs">{contractNumber}</td>
                    <td className="p-2.5 font-mono text-xs">{c.booking_id.slice(0, 8)}...</td>
                    <td className="p-2.5 text-xs font-mono">
                      {depositAmount != null ? depositAmount.toLocaleString() : '-'}
                    </td>
                    <td className="p-2.5">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          depositStatus === 'paid'
                            ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300'
                            : depositStatus === 'refunded'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                              : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                        }`}
                      >
                        {depositStatus}
                      </Badge>
                    </td>
                    <td className="p-2.5">
                      {licenceVerified === true ? (
                        <Check className="h-4 w-4 text-green-600" />
                      ) : licenceVerified === false ? (
                        <X className="h-4 w-4 text-red-500" />
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-2.5 text-xs text-muted-foreground hidden lg:table-cell max-w-[200px] truncate">
                      {c.terms ?? '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
