import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ChevronDown, Building2, Loader2, Network } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useContactHierarchy, useContactChildren, type HierarchyNode } from '@/hooks/useCrm';

function HierarchyRow({ node, currentId, depth = 0 }: { node: HierarchyNode; currentId: string; depth?: number }) {
  const [expanded, setExpanded] = useState(node.id === currentId || depth === 0);
  const children = useContactChildren(expanded && node.children_count > 0 && node.children.length === 0 ? node.id : undefined);
  const kids = node.children.length > 0 ? node.children : (children.data ?? []).map(c => ({ ...c, parent_id: node.id, depth: depth + 1, children: [], children_count: c.children_count }));

  return (
    <div style={{ marginLeft: depth * 20 }}>
      <div className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${node.id === currentId ? 'bg-primary/10 font-semibold' : 'hover:bg-muted/50'}`}>
        {node.children_count > 0 ? (
          <Button variant="ghost" size="icon-sm" aria-label={expanded ? 'Collapse' : 'Expand'} onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </Button>
        ) : <span className="w-7" />}
        <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
        {node.id === currentId ? (
          <span>{node.name}</span>
        ) : (
          <Link to={`/crm/customers/${node.id}`} className="hover:underline">{node.name}</Link>
        )}
        <Badge variant="outline" className="ml-auto text-xs">{node.contact_type}</Badge>
        {node.children_count > 0 && <span className="text-xs text-muted-foreground">({node.children_count})</span>}
      </div>
      {expanded && kids.map((child) => (
        <HierarchyRow key={child.id} node={child as HierarchyNode} currentId={currentId} depth={depth + 1} />
      ))}
      {expanded && children.isLoading && (
        <div style={{ marginLeft: 20 }} className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading…
        </div>
      )}
    </div>
  );
}

export function ContactHierarchy({ contactId }: { contactId: string }) {
  const { data: root, isLoading } = useContactHierarchy(contactId);

  if (isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading hierarchy…</div>;
  if (!root) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Network className="h-4 w-4" /> Company Hierarchy
        </CardTitle>
      </CardHeader>
      <CardContent>
        <HierarchyRow node={root} currentId={contactId} />
      </CardContent>
    </Card>
  );
}
