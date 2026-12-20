import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Contract #</TableHead>
                <TableHead>Booking</TableHead>
                <TableHead>Deposit</TableHead>
                <TableHead>Deposit Status</TableHead>
                <TableHead>Licence Verified</TableHead>
                <TableHead className="hidden lg:table-cell">Terms</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contracts.map((c: RentalContract) => {
                const extra = c as unknown as Record<string, unknown>;
                const contractNumber = (extra.contract_number ?? c.id.slice(0, 8)) as string;
                const depositAmount = c.deposit_amount;
                const depositStatus = (extra.deposit_status ?? '-') as string;
                const licenceVerified = c.driver_licence_verified;

                return (
                  <TableRow
                    key={c.id}
                    className="erp-table-row cursor-pointer"
                    onClick={() => navigate(`/fleet/rental/bookings/${c.booking_id}`)}
                  >
                    <TableCell className="font-mono text-xs">{contractNumber}</TableCell>
                    <TableCell className="font-mono text-xs">{c.booking_id.slice(0, 8)}...</TableCell>
                    <TableCell className="text-xs font-mono">
                      {depositAmount != null ? depositAmount.toLocaleString() : '-'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          depositStatus === 'paid'
                            ? 'bg-success-surface text-success-foreground dark:bg-success dark:text-success-foreground/70'
                            : depositStatus === 'refunded'
                              ? 'bg-primary/10 text-primary dark:bg-primary dark:text-primary/70'
                              : 'bg-muted text-foreground dark:bg-foreground dark:text-muted-foreground'
                        }`}
                      >
                        {depositStatus}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {licenceVerified === true ? (
                        <Check className="h-4 w-4 text-success-foreground" />
                      ) : licenceVerified === false ? (
                        <X className="h-4 w-4 text-destructive" />
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground hidden lg:table-cell max-w-[200px] truncate">
                      {c.terms ?? '-'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
