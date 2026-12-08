import React from 'react';
import { useMsal } from '@azure/msal-react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Loader2, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getGraphClient } from '@/services/graphService';
import { listMyItRequests, ItRequestListNotReadyError, type ItRequestSummary } from '@/modules/it-request/itRequestService';

export const MY_IT_REQUESTS_QUERY_KEY = ['it-requests', 'mine'] as const;

const statusClass: Record<string, string> = {
  Submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  'In Progress': 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  Completed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  Declined: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
};

/** The signed-in person's IT requests and where each one stands. */
export const MyITRequests: React.FC<{ email: string }> = ({ email }) => {
  const { instance } = useMsal();
  const query = useQuery<ItRequestSummary[]>({
    queryKey: [...MY_IT_REQUESTS_QUERY_KEY, email.toLowerCase()],
    enabled: !!email,
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof ItRequestListNotReadyError) && count < 1,
    queryFn: async () => {
      const client = await getGraphClient(instance);
      if (!client) throw new Error('Sign in again to see your requests.');
      return listMyItRequests(client, email);
    },
  });

  const requests = query.data ?? [];

  return (
    <Card className="dark:bg-gray-800 dark:border-white/10">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="dark:text-gray-100">My IT requests</CardTitle>
          <CardDescription className="dark:text-gray-400">
            Requests you sent from this form. The IT Unit updates the status as they work on them.
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching || !email}>
          {query.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          <span className="ml-2">Refresh</span>
        </Button>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <p className="py-8 text-center text-muted-foreground">Loading your requests...</p>
        ) : query.error instanceof ItRequestListNotReadyError ? (
          <p className="py-8 text-center text-muted-foreground">IT requests are not set up yet. Please contact the IT Unit directly.</p>
        ) : query.isError ? (
          <p className="py-8 text-center text-muted-foreground">Your requests could not be loaded. Press Refresh to try again.</p>
        ) : requests.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">You have not sent any IT requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ref</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Request</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>IT notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">#{r.id}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.submittedAt ? format(new Date(r.submittedAt), 'd MMM yyyy') : ''}</TableCell>
                    <TableCell>
                      <div className="font-medium">{r.requestType}</div>
                      {r.summary && <div className="text-xs text-muted-foreground">{r.summary}</div>}
                    </TableCell>
                    <TableCell>{r.priority}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={statusClass[r.status] ?? ''}>{r.status}</Badge>
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-pre-wrap text-sm">{r.itNotes}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
