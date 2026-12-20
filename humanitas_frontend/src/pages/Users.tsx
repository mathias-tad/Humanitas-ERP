import { ActionMenu } from "@/components/ActionMenu";
import { LucideEye } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

function Accounts() {
  return (
    <>
      <div className="p-4 w-full mx-auto">
        <h1 className="text-xl font-bold text-foreground mb-4">Employees List</h1>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          {/* You can add filters or search bars here in the future */}
          <div className="flex items-center gap-4">
            <input
              type="text"
              placeholder="Search employees..."
              className="px-4 py-2 border border-input bg-background text-foreground rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select className="px-3 py-2 border border-input rounded-lg bg-background text-foreground">
              <option value="">All Departments</option>
              <option value="development">Development</option>
              <option value="product">Product</option>
              <option value="hr">HR</option>
            </select>
            <select className="px-3 py-2 border border-input rounded-lg bg-background text-foreground">
              <option value="">All States</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <button className="text-sm text-destructive hover:underline">
              Reset
            </button>
            <button className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm">
              Add User
            </button>
          </div>
        </div>
        <div className="bg-card shadow-sm rounded-lg border border-border overflow-hidden">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead></TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>KPI</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className="erp-table-row">
                <TableCell>
                  <img className="w-12 h-12 rounded-full object-cover border border-border" />
                </TableCell>
                <TableCell className="text-foreground">John Doe</TableCell>
                <TableCell className="text-muted-foreground">Software Engineer</TableCell>
                <TableCell className="text-muted-foreground">Development</TableCell>
                <TableCell className="text-muted-foreground">90%</TableCell>
                <TableCell>
                  <span className="px-3 py-1 text-xs font-medium bg-success-surface text-success-foreground rounded-full">
                    Active
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-4 text-primary">
                    <ActionMenu />
                    <span>|</span>
                    <LucideEye
                      size={20}
                      className="cursor-pointer hover:text-primary/80"
                    />
                  </div>
                </TableCell>
              </TableRow>
              <TableRow className="erp-table-row">
                <TableCell>
                  <img className="w-12 h-12 rounded-full object-cover border border-border" />
                </TableCell>
                <TableCell className="text-foreground">Jane Smith</TableCell>
                <TableCell className="text-muted-foreground">Product Manager</TableCell>
                <TableCell className="text-muted-foreground">Product</TableCell>
                <TableCell className="text-muted-foreground">80%</TableCell>
                <TableCell>
                  <span className="px-3 py-1 text-xs font-medium bg-destructive-surface text-destructive rounded-full">
                    Inactive
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-4 text-primary">
                    <ActionMenu />
                    <span>|</span>
                    <LucideEye
                      size={20}
                      className="cursor-pointer hover:text-primary/80"
                    />
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </>
  );
}
export default Accounts;
