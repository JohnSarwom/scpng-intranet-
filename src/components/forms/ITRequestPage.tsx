import React from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useMsal } from '@azure/msal-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FormRenderer } from '@/components/forms/FormRenderer';
import { FormLayoutWrapper } from '@/components/forms/FormLayoutWrapper';
import { ITRequestPaper } from '@/components/forms/ITRequestPaper';
import { MyITRequests, MY_IT_REQUESTS_QUERY_KEY } from '@/components/forms/MyITRequests';
import { itRequestTemplate } from '@/config/formTemplates';
import { FormSubmission } from '@/types/forms';
import { useGraphProfile } from '@/hooks/useGraphProfile';
import { getGraphClient } from '@/services/graphService';
import { buildItRequestFields, type ItRequester } from '@/modules/it-request/fields';
import { submitItRequest } from '@/modules/it-request/itRequestService';
import { describeItRequestError } from '@/modules/it-request/saveErrors';
import { getNotifyRecipients, sendItRequestNotification } from '@/modules/it-request/notify';

const DRAFT_KEY = `form_draft_${itRequestTemplate.id}`;

const ITRequestPage: React.FC = () => {
  const { instance, accounts } = useMsal();
  const { profile } = useGraphProfile();
  const queryClient = useQueryClient();

  const form = useForm({ defaultValues: {} });
  const liveValues = useWatch({ control: form.control });

  // The requester comes from the Microsoft sign-in (with roster names), never from what was typed.
  const account = accounts[0];
  const requester: ItRequester = {
    name: profile?.displayName || account?.name || '',
    email: profile?.mail || account?.username || '',
    jobTitle: profile?.jobTitle,
    unit: profile?.department,
    division: profile?.officeLocation,
  };

  const handleFormSubmit = async (data: Record<string, unknown>) => {
    try {
      const fields = buildItRequestFields(data, requester);
      const client = await getGraphClient(instance);
      if (!client) throw new Error('No MSAL accounts found.');
      const created = await submitItRequest(client, fields);
      localStorage.removeItem(DRAFT_KEY);
      void queryClient.invalidateQueries({ queryKey: MY_IT_REQUESTS_QUERY_KEY });
      toast.success(`IT request #${created.id} sent to the IT Unit.`, {
        description: 'You can follow it under My Applications.',
      });
      // The request is already saved; a failed email must not undo that.
      sendItRequestNotification(client, getNotifyRecipients(), fields, created.id).catch(error =>
        console.warn('[ITRequest] saved, but the email to the IT Unit failed', error),
      );
    } catch (error) {
      console.error('[ITRequest] submit failed', error);
      throw new Error(describeItRequestError(error));
    }
  };

  const handleFormSave = async (data: Record<string, unknown>) => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
    } catch (error) {
      console.error('[ITRequest] could not save the draft', error);
    }
  };

  // Load draft from localStorage on mount
  React.useEffect(() => {
    const savedDraft = localStorage.getItem(DRAFT_KEY);
    if (!savedDraft) return;
    try {
      form.reset(JSON.parse(savedDraft));
      toast.info('Loaded your previously saved draft.');
    } catch (error) {
      console.error('[ITRequest] could not read the saved draft', error);
    }
  }, [form]);

  const paperSubmission: FormSubmission = {
    id: `draft_${itRequestTemplate.id}`,
    formTemplateId: itRequestTemplate.id,
    status: 'draft',
    data: liveValues as Record<string, unknown>,
    submittedBy: requester.email,
    submittedAt: '',
    history: [],
  };

  return (
    <FormProvider {...form}>
      <FormLayoutWrapper
        title="IT Request"
        template={itRequestTemplate}
        digitalContent={
          <FormRenderer
            template={itRequestTemplate}
            mode="fill"
            onSubmit={handleFormSubmit}
            onSave={handleFormSave}
            onCancel={() => window.history.back()}
          />
        }
        paperContent={<ITRequestPaper submission={paperSubmission} requester={requester} />}
        trackingContent={<MyITRequests email={requester.email} />}
      />
    </FormProvider>
  );
};
export default ITRequestPage;
