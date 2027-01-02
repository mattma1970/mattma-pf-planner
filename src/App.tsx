import { useState, useEffect, useMemo } from 'react';
import { useAccounts, usePersons, useForecast, useAssumptions, useEvents, useSettings, useEpochs, useScenarios } from './hooks';
import { ScenariosTab } from './components/scenarios/ScenariosTab';
import { ScenarioDiffPanel } from './components/scenarios/ScenarioDiffPanel';
import { applyOverlay, validateOverlayReferences } from './scenarios';
import { calculateForecast } from './engine';
import { SpreadsheetView } from './components/spreadsheet';
import { NetWorthChart, IncomeExpenseChart } from './components/charts';
import { AccountModal, EpochAssumptionsMatrix, EventModal } from './components/configuration';
import { Header } from './components/Header';
import { ScenarioChat } from './components/chat/ScenarioChat';
import type { PlanData } from './schemas/plan-file';
import { Modal, Button } from './components/ui';
import { filterForecastYears, resolveForecastYears } from './data/forecast-years';
import type { Account, AccountInput } from './schemas/account';
import type { Event } from './schemas/event';
import type { Epoch } from './schemas/epoch';
import type { Assumptions } from './schemas/assumption';
import { defaultSourceConfigs, type SuperContributionSourceConfig } from './schemas/settings';
import type { PersonColor } from './schemas/person';

const personColorOptions: { value: PersonColor; bgClass: string }[] = [
  { value: 'indigo', bgClass: 'bg-indigo-500' },
  { value: 'blue', bgClass: 'bg-blue-500' },
  { value: 'emerald', bgClass: 'bg-emerald-500' },
  { value: 'amber', bgClass: 'bg-amber-500' },
  { value: 'rose', bgClass: 'bg-rose-500' },
  { value: 'purple', bgClass: 'bg-purple-500' },
  { value: 'cyan', bgClass: 'bg-cyan-500' },
  { value: 'orange', bgClass: 'bg-orange-500' },
];

function App() {
  const { accounts, create: createAccount, update: updateAccount, remove: removeAccount, reorder: reorderAccounts, refresh: refreshAccounts } = useAccounts();
  const { events, create: createEvent, update: updateEvent, remove: removeEvent, refresh: refreshEvents } = useEvents();
  const { epochs, create: createEpoch, update: updateEpoch, remove: removeEpoch, refresh: refreshEpochs } = useEpochs();
  const { persons, create: createPerson, update: updatePerson, remove: removePerson, refresh: refreshPersons } = usePersons();
  const { assumptions, update: updateAssumptions, refresh: refreshAssumptions } = useAssumptions();
  const { settings, updateSettings, refresh: refreshSettings } = useSettings();

  const currentYear = new Date().getFullYear();
  // Opening balances are anchored to the plan's Opening Balance Year (assumptions.startYear),
  // not the system clock, so a plan set up in an earlier year rolls forward correctly.
  const { startYear, endYear } = resolveForecastYears(assumptions, currentYear);
  const { forecast, loading, refresh: refreshForecast } = useForecast(startYear, endYear);
  // Years before the Display Year setting are still calculated; they are only hidden here.
  const displayForecast = useMemo(
    () => filterForecastYears(forecast, settings.displayYear),
    [forecast, settings.displayYear],
  );

  // Snapshot of the live plan for the AI scenario chat (null until assumptions load).
  const scenarioPlan = useMemo<PlanData | null>(
    () => (assumptions ? { persons, accounts, events, epochs, assumptions, settings } : null),
    [persons, accounts, events, epochs, assumptions, settings],
  );

  // Saved scenarios (overlay library) and the non-destructive preview selection.
  const { scenarios, save: saveScenarioAction, remove: removeScenario, refresh: refreshScenarios, setColor: updateScenarioColor, setDescription: updateScenarioDescription, reorder: reorderScenarios } = useScenarios();
  const [activeTab, setActiveTab] = useState<'plan' | 'scenarios'>('plan');
  const [previewScenarioId, setPreviewScenarioId] = useState<string | null>(null);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === previewScenarioId) ?? null,
    [scenarios, previewScenarioId],
  );

  // Non-destructive preview: the selected scenario's overlay is applied in
  // memory only — the stored plan in IndexedDB is never touched. The merged plan
  // (not just its forecast) is what the spreadsheet/charts display, so the
  // assumptions shown always match the numbers being shown.
  const previewPlan = useMemo<PlanData | null>(
    () => (activeScenario && scenarioPlan ? applyOverlay(scenarioPlan, activeScenario.overlay) : null),
    [activeScenario, scenarioPlan],
  );

  const previewForecast = useMemo(() => {
    if (!previewPlan) return null;
    return filterForecastYears(calculateForecast({ ...previewPlan, startYear, endYear }), settings.displayYear);
  }, [previewPlan, startYear, endYear, settings.displayYear]);

  const effectiveForecast = previewForecast ?? displayForecast;

  // While previewing a scenario the plan view is read-only: edits/reordering
  // target the live plan and would be misleading next to scenario numbers.
  const viewAccounts = (previewPlan?.accounts ?? accounts) as unknown as Account[];
  const viewEpochs = previewPlan?.epochs ?? epochs;
  const viewPersons = previewPlan?.persons ?? persons;
  const viewEvents = (previewPlan?.events ?? events) as unknown as Event[];

  const handleDeleteScenario = async (id: string) => {
    if (!window.confirm('Delete this saved scenario?')) return;
    await removeScenario(id);
    if (previewScenarioId === id) setPreviewScenarioId(null);
  };

  const handleScenarioChatApplied = () => {
    refreshAccounts();
    refreshEvents();
    refreshEpochs();
    refreshPersons();
    refreshAssumptions();
    refreshForecast();
    refreshScenarios();
  };

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [showEpochs, setShowEpochs] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [showEvents, setShowEvents] = useState(false);
  const [eventSort, setEventSort] = useState<'tag' | 'year'>('tag');
  const [eventSearch, setEventSearch] = useState('');

  // Distinct tags across all events, for autocomplete in the event form.
  const existingTags = useMemo(
    () =>
      Array.from(
        new Set(events.map((e) => e.tag?.trim()).filter((t): t is string => !!t))
      ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
    [events]
  );

  // Events modal sorting: 'tag' (default) groups by tag alphabetically (case-insensitive)
  // with year ascending inside each tag; untagged events sort last. 'year' sorts by year only.
  const sortedEvents = useMemo(() => {
    // Uses the preview-merged events when a scenario is selected, so the modal
    // matches the numbers on screen (read-only in that case).
    const list = [...viewEvents];
    if (eventSort === 'year') {
      list.sort((a, b) => a.year - b.year);
    } else {
      list.sort((a, b) => {
        const ta = a.tag?.trim();
        const tb = b.tag?.trim();
        if (!ta && !tb) return a.year - b.year;
        if (!ta) return 1;
        if (!tb) return -1;
        const cmp = ta.localeCompare(tb, undefined, { sensitivity: 'base' });
        return cmp !== 0 ? cmp : a.year - b.year;
      });
    }
    return list;
  }, [viewEvents, eventSort]);

  // Search filter for the events list: matches description, tag, or year (substring, case-insensitive).
  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    if (!q) return sortedEvents;
    return sortedEvents.filter(
      (e) =>
        e.description.toLowerCase().includes(q) ||
        (e.tag?.toLowerCase().includes(q) ?? false) ||
        e.year.toString().includes(q)
    );
  }, [sortedEvents, eventSearch]);
  const [showEventHighlights, setShowEventHighlights] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonBirthYear, setNewPersonBirthYear] = useState('');

  useEffect(() => {
    refreshForecast();
  }, [accounts, assumptions, epochs, events, settings, refreshForecast]);

  const handleDataChange = async () => {
    await Promise.all([
      refreshPersons(),
      refreshAccounts(),
      refreshEvents(),
      refreshEpochs(),
      refreshAssumptions(),
      refreshSettings(),
    ]);
    await refreshForecast();
  };

  const handleAddAccount = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const handleEditAccount = (account: Account) => {
    setEditingAccount(account);
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (data: Omit<AccountInput, 'id'>) => {
    if (editingAccount) {
      await updateAccount(editingAccount.id, data as never);
    } else {
      await createAccount(data as never);
    }
    setAccountModalOpen(false);
    await refreshForecast();
  };

  const handleAccountClick = (accountId: string) => {
    const account = accounts.find((a) => a.id === accountId);
    if (account) {
      handleEditAccount(account as unknown as Account);
    }
  };

  const handleSaveEpoch = async (id: string, updates: Partial<Epoch>) => {
    await updateEpoch(id, updates);
    await refreshEpochs();
    await refreshForecast();
  };

  const handleCreateEpoch = async (data: Omit<Epoch, 'id'>) => {
    await createEpoch(data);
    await refreshEpochs();
    await refreshForecast();
  };

  const handleDeleteEpoch = async (id: string) => {
    await removeEpoch(id);
    await refreshEpochs();
    await refreshForecast();
  };

  const handleSaveAssumptions = async (updated: Assumptions) => {
    await updateAssumptions(updated as never);
    await refreshForecast();
  };

  const handleAddEvent = () => {
    setEditingEvent(null);
    setEventModalOpen(true);
  };

  const handleEditEvent = (event: Event) => {
    setEditingEvent(event);
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (data: Omit<Event, 'id'>) => {
    if (editingEvent) {
      await updateEvent(editingEvent.id, data as never);
    } else {
      await createEvent(data as never);
    }
    setEventModalOpen(false);
  };

  const handleDeleteEvent = async (eventId: string) => {
    await removeEvent(eventId);
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <Header 
        onAddAccount={handleAddAccount} 
        onShowAssumptions={() => setShowEpochs(true)}
        onShowEvents={() => setShowEvents(true)}
        onShowSettings={() => setShowSettings(true)}
        onShowScenarios={() => setActiveTab('scenarios')}
        onDataChange={handleDataChange}
        showEventHighlights={showEventHighlights}
        onToggleEventHighlights={() => setShowEventHighlights(!showEventHighlights)}
      />
      <div className="flex items-center gap-1 border-b border-gray-200 bg-white px-4">
        {(['plan', 'scenarios'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`-mb-px border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === tab
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {tab === 'plan' ? 'Plan' : 'Scenarios'}
          </button>
        ))}
      </div>
      {activeTab === 'scenarios' && (
        <div className="flex h-[calc(100vh-93px)]">
          <div className="flex-1 overflow-y-auto p-4">
            <ScenariosTab
              plan={scenarioPlan}
              scenarios={scenarios}
              startYear={startYear}
              endYear={endYear}
              onDeleteScenario={handleDeleteScenario}
              onUpdateColor={updateScenarioColor}
              onUpdateDescription={updateScenarioDescription}
              onReorder={reorderScenarios}
              accounts={accounts}
              monitors={settings.monitors}
              onUpdateMonitors={(monitors) => updateSettings({ monitors })}
            />
          </div>
          {/* Docked AI chat: stays mounted while the tab is open so history persists. */}
          <ScenarioChat
            variant="docked"
            isOpen
            onClose={() => setActiveTab('plan')}
            plan={scenarioPlan}
            startYear={startYear}
            endYear={endYear}
            onApplied={handleScenarioChatApplied}
            onSaveScenario={(overlay) => (scenarioPlan ? saveScenarioAction(overlay, scenarioPlan) : undefined)}
          />
        </div>
      )}
      {activeTab === 'plan' && (
      <main className="p-4">
        {loading ? (
          <div className="flex items-center justify-center h-64 text-gray-500">
            Loading forecast...
          </div>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-gray-600">Viewing:</label>
              <select
                value={previewScenarioId ?? ''}
                onChange={(e) => setPreviewScenarioId(e.target.value || null)}
                className="rounded border border-gray-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="">Live plan</option>
                {scenarios.map((s) => {
                  const stale = scenarioPlan ? validateOverlayReferences(s.overlay, scenarioPlan).length > 0 : false;
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {stale ? ' ⚠ (stale)' : ''}
                    </option>
                  );
                })}
              </select>
              {activeScenario && (
                <span className="inline-flex items-center gap-2 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-700">
                  <span>
                    Previewing “{activeScenario.name}” — showing this scenario’s assumptions. Your live plan is unchanged (read-only).
                  </span>
                  <button
                    onClick={() => setPreviewScenarioId(null)}
                    className="rounded border border-amber-300 bg-white px-1.5 py-0.5 font-medium text-amber-800 hover:bg-amber-100"
                  >
                    Exit preview
                  </button>
                </span>
              )}
            </div>
            {activeScenario && scenarioPlan && (
              <ScenarioDiffPanel scenario={activeScenario} baseline={scenarioPlan} />
            )}
            <SpreadsheetView
              forecast={effectiveForecast}
              accounts={viewAccounts}
              epochs={viewEpochs}
              persons={viewPersons}
              events={viewEvents}
              showEventHighlights={showEventHighlights}
              eventHighlightColor={settings.eventHighlightColor}
              sectionHeaderColor={settings.sectionHeaderColor}
              onAccountClick={previewPlan ? undefined : handleAccountClick}
              onReorder={previewPlan ? undefined : (_type, accountIds) => reorderAccounts(accountIds)}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
              <NetWorthChart
                forecast={effectiveForecast}
                events={viewEvents}
                accounts={viewAccounts}
                persons={viewPersons}
              />
              <IncomeExpenseChart forecast={effectiveForecast} />
            </div>
          </>
        )}
      </main>
      )}
      <AccountModal
        isOpen={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        account={editingAccount as unknown as Account | undefined}
        accounts={accounts as unknown as Account[]}
        persons={persons}
        settings={settings}
        onSubmit={handleSaveAccount}
        onDelete={removeAccount}
        epochs={epochs}
        planYears={{ startYear, endYear }}
        onViewEpoch={() => setShowEpochs(true)}
      />
      <Modal isOpen={showEpochs} onClose={() => setShowEpochs(false)} title="Epochs & Assumptions" size="xl">
        {assumptions && (
          <EpochAssumptionsMatrix
            epochs={viewEpochs}
            accounts={viewAccounts}
            assumptions={previewPlan?.assumptions ?? assumptions}
            onSaveEpoch={handleSaveEpoch}
            onCreateEpoch={handleCreateEpoch}
            onDeleteEpoch={handleDeleteEpoch}
            onSaveAssumptions={handleSaveAssumptions}
            readOnly={!!previewPlan}
          />
        )}
      </Modal>
      <Modal
        isOpen={showEvents}
        onClose={() => {
          setShowEvents(false);
          setEventSearch('');
        }}
        title="Events"
        widthClassName="max-w-[40rem]"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-600">
              Sort by
              <select
                value={eventSort}
                onChange={(e) => setEventSort(e.target.value as 'tag' | 'year')}
                className="px-2 py-1 border border-gray-300 rounded text-sm"
              >
                <option value="tag">Tag, then year</option>
                <option value="year">Year</option>
              </select>
            </label>
            <div className="relative flex-1 max-w-xs ml-auto">
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"
                />
              </svg>
              <input
                type="text"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Search title, tag, year…"
                className="w-full pl-9 pr-3 py-1.5 rounded-full border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <Button onClick={handleAddEvent}>Add Event</Button>
          </div>
          {viewEvents.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No events configured</p>
          ) : filteredEvents.length === 0 ? (
            <p className="text-gray-500 text-center py-4">
              No events match “{eventSearch.trim()}”
            </p>
          ) : (
            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
              {filteredEvents.map((event) => (
                <div key={event.id} className="flex items-center justify-between p-3 bg-gray-50 rounded">
                  <div>
                    <span className="font-medium">{event.description}</span>
                    {event.tag && (
                      <span className="ml-2 inline-block px-2 py-0.5 text-xs rounded-full bg-blue-100 text-blue-800 align-middle">
                        {event.tag}
                      </span>
                    )}
                    <span className="text-gray-500 ml-2">({event.year})</span>
                    <span className="text-gray-600 ml-2">${event.amount.toLocaleString()}</span>
                    {event.notes && (
                      <p className="text-xs text-gray-500 mt-1 whitespace-pre-wrap">{event.notes}</p>
                    )}
                  </div>
                  {!previewPlan && (
                    <div className="flex gap-2">
                      <Button variant="secondary" onClick={() => handleEditEvent(event as unknown as Event)}>
                        Edit
                      </Button>
                      <Button variant="danger" onClick={() => handleDeleteEvent(event.id)}>
                        Delete
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
      <EventModal
        isOpen={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        event={editingEvent ?? undefined}
        accounts={accounts as unknown as Account[]}
        persons={persons}
        forecast={forecast}
        settings={settings}
        existingTags={existingTags}
        onSave={handleSaveEvent}
      />
      <Modal isOpen={showSettings} onClose={() => setShowSettings(false)} title="Settings" size="lg">
        <div className="space-y-6">
          {/* People Section */}
          <div>
            <h3 className="text-sm font-semibold text-blue-800 mb-4">People</h3>
            <div className="space-y-2">
              {persons.map((person) => (
                <div key={person.id} className="flex items-center gap-3 p-2 bg-gray-50 rounded">
                  {editingPersonId === person.id ? (
                    <div className="flex items-center gap-3 flex-1" data-person-edit>
                      <div className="flex gap-1">
                        {personColorOptions.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updatePerson(person.id, { color: opt.value })}
                            className={`w-5 h-5 rounded-full ${opt.bgClass} ${
                              person.color === opt.value ? 'ring-2 ring-offset-1 ring-gray-400' : ''
                            }`}
                          />
                        ))}
                      </div>
                      <input
                        type="text"
                        defaultValue={person.name}
                        className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm"
                        onBlur={(e) => {
                          const relatedTarget = e.relatedTarget as HTMLElement | null;
                          const isClickingWithinEditArea = relatedTarget?.closest('[data-person-edit]');
                          if (!isClickingWithinEditArea) {
                            updatePerson(person.id, { name: e.target.value });
                            setEditingPersonId(null);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            updatePerson(person.id, { name: (e.target as HTMLInputElement).value });
                            setEditingPersonId(null);
                          }
                        }}
                        autoFocus
                      />
                      <input
                        type="number"
                        defaultValue={person.birthYear}
                        className="w-20 px-2 py-1 border border-gray-300 rounded text-sm"
                        placeholder="Birth Year"
                        onBlur={(e) => {
                          updatePerson(person.id, { birthYear: parseInt(e.target.value) || person.birthYear });
                        }}
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          const container = e.currentTarget.closest('[data-person-edit]');
                          const nameInput = container?.querySelector('input[type="text"]') as HTMLInputElement | null;
                          const birthYearInput = container?.querySelector('input[type="number"]') as HTMLInputElement | null;
                          if (nameInput) {
                            updatePerson(person.id, { 
                              name: nameInput.value,
                              birthYear: birthYearInput ? parseInt(birthYearInput.value) || person.birthYear : person.birthYear
                            });
                          }
                          setEditingPersonId(null);
                        }}
                        className="text-blue-600 hover:text-blue-800 text-xs"
                      >
                        Done
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className={`w-3 h-3 rounded-full ${personColorOptions.find(o => o.value === person.color)?.bgClass ?? 'bg-indigo-500'}`} />
                      <span className="flex-1 text-sm">{person.name}</span>
                      <span className="text-xs text-gray-500">Born {person.birthYear}</span>
                      <button
                        onClick={() => setEditingPersonId(person.id)}
                        className="text-blue-600 hover:text-blue-800 text-xs"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete ${person.name}?`)) {
                            removePerson(person.id);
                          }
                        }}
                        className="text-red-600 hover:text-red-800 text-xs"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              ))}
              {persons.length === 0 && (
                <p className="text-sm text-gray-500 italic">No people configured. Add a person to track individual tax and super.</p>
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                placeholder="Name"
                className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm"
              />
              <input
                type="number"
                value={newPersonBirthYear}
                onChange={(e) => setNewPersonBirthYear(e.target.value)}
                placeholder="Birth Year"
                className="w-24 px-2 py-1 border border-gray-300 rounded text-sm"
              />
              <button
                onClick={() => {
                  if (newPersonName && newPersonBirthYear) {
                    createPerson({ name: newPersonName, birthYear: parseInt(newPersonBirthYear) });
                    setNewPersonName('');
                    setNewPersonBirthYear('');
                  }
                }}
                disabled={!newPersonName || !newPersonBirthYear}
                className="px-3 py-1 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Add
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              People are used to track account ownership, super contribution caps, and tax obligations.
            </p>
          </div>

          <div className="border-t pt-6">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Default Tax Funding Account
            </label>
            <select
              value={settings.defaultTaxFundingAccountId ?? ''}
              onChange={(e) => updateSettings({ defaultTaxFundingAccountId: e.target.value || undefined })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Not configured</option>
              {(accounts as unknown as Account[])
                .filter((a) => a.type === 'asset')
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              Select the account that will be used to pay tax obligations
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Default Bank Account
            </label>
            <select
              value={settings.defaultBankAccountId ?? ''}
              onChange={(e) => updateSettings({ defaultBankAccountId: e.target.value || undefined })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">None</option>
              {(accounts as unknown as Account[])
                .filter((a) => a.type === 'asset')
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              Default account for income deposits, expense funding, asset returns, and liability payments
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Growth Base Calculation Method
            </label>
            <select
              value={settings.growthCalculationMethod ?? 'openingBalance'}
              onChange={(e) => updateSettings({ growthCalculationMethod: e.target.value as 'openingBalance' | 'averageBalance' })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="openingBalance">Opening Balance</option>
              <option value="averageBalance">Average Balance</option>
            </select>
            <p className="text-xs text-gray-500 mt-1">
              Opening Balance: Growth calculated on start-of-year balance only. 
              Average Balance: Growth on opening + 50% of transfers (assumes mid-year transactions).
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Event Highlight Color
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.eventHighlightColor}
                onChange={(e) => updateSettings({ eventHighlightColor: e.target.value })}
                className="h-10 w-20 rounded border border-gray-300 cursor-pointer"
              />
              <span className="text-sm text-gray-500">{settings.eventHighlightColor}</span>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Section Header Color
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.sectionHeaderColor ?? '#3b82f6'}
                onChange={(e) => updateSettings({ sectionHeaderColor: e.target.value })}
                className="h-10 w-20 rounded border border-gray-300 cursor-pointer"
              />
              <span className="text-sm text-gray-500">{settings.sectionHeaderColor ?? '#3b82f6'}</span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Background color for section headers (Account, Details, Calculated Totals)
            </p>
          </div>

          {/* Forecast Years */}
          <div className="border-t pt-6">
            <h3 className="text-sm font-semibold text-amber-800 mb-4">Forecast Years</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Opening Balance Year
                </label>
                <input
                  type="number"
                  value={assumptions?.startYear ?? ''}
                  placeholder={String(currentYear)}
                  disabled={!assumptions}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    const parsed = v === '' ? undefined : parseInt(v, 10);
                    updateAssumptions({ startYear: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  The year account opening balances apply to. The forecast starts here instead of the
                  current system year, so opening balances roll forward with growth and transactions
                  as time passes. Leave blank to anchor to the current year.
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Forecast End Year
                </label>
                <input
                  type="number"
                  value={assumptions?.endYear ?? ''}
                  placeholder={String((assumptions?.startYear ?? currentYear) + 40)}
                  disabled={!assumptions}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    const parsed = v === '' ? undefined : parseInt(v, 10);
                    updateAssumptions({ endYear: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  The final year of the forecast. Defaults to Opening Balance Year + 40.
                </p>
              </div>
            </div>
            {assumptions?.startYear !== undefined && assumptions?.endYear !== undefined && assumptions.endYear <= assumptions.startYear && (
              <p className="text-xs text-red-600 mt-2">
                The end year must be after the opening balance year — the forecast will be clamped to
                at least one year after it.
              </p>
            )}
          </div>

          {/* Display Year */}
          <div className="border-t pt-6">
            <h3 className="text-sm font-semibold text-amber-800 mb-4">Display</h3>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Display Year
              </label>
              <input
                type="number"
                value={settings.displayYear ?? ''}
                placeholder="Show all years"
                onChange={(e) => {
                  const v = e.target.value.trim();
                  const parsed = v === '' ? undefined : parseInt(v, 10);
                  updateSettings({ displayYear: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-gray-500 mt-1">
                Years before the Display Year are still calculated but hidden from the spreadsheet
                and charts. Leave blank to show every year from the Opening Balance Year.
              </p>
            </div>
          </div>

          {/* Tax Settings */}
          <div className="border-t pt-6">
            <h3 className="text-sm font-semibold text-green-800 mb-4">Tax Settings</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Company Tax Rate (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={(settings.companyTaxRate ?? 0.30) * 100}
                  onChange={(e) => updateSettings({ companyTaxRate: (parseFloat(e.target.value) || 30) / 100 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Used to calculate franking credits on dividend income (default 30% for Australian companies)
                </p>
              </div>
            </div>
          </div>

          {/* Superannuation Settings */}
          <div className="border-t pt-6">
            <h3 className="text-sm font-semibold text-purple-800 mb-4">Superannuation Settings</h3>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Preservation Age
                </label>
                <input
                  type="number"
                  value={settings.super?.preservationAge ?? 67}
                  onChange={(e) => updateSettings({ 
                    super: { ...settings.super, preservationAge: parseInt(e.target.value) || 67 } 
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Carry Forward Years
                </label>
                <input
                  type="number"
                  value={settings.super?.carryForwardYears ?? 5}
                  onChange={(e) => updateSettings({ 
                    super: { ...settings.super, carryForwardYears: parseInt(e.target.value) || 5 } 
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Concessional Cap ($)
                </label>
                <input
                  type="number"
                  value={settings.super?.concessionalCap ?? 30000}
                  onChange={(e) => updateSettings({ 
                    super: { ...settings.super, concessionalCap: parseInt(e.target.value) || 30000 } 
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Non-Concessional Cap ($)
                </label>
                <input
                  type="number"
                  value={settings.super?.nonConcessionalCap ?? 120000}
                  onChange={(e) => updateSettings({ 
                    super: { ...settings.super, nonConcessionalCap: parseInt(e.target.value) || 120000 } 
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Contributions Tax Rate (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={(settings.super?.contributionsTaxRate ?? 0.15) * 100}
                  onChange={(e) => updateSettings({ 
                    super: { ...settings.super, contributionsTaxRate: (parseFloat(e.target.value) || 15) / 100 } 
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Div 293 Rate (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={(settings.super?.div293Rate ?? 0.15) * 100}
                  onChange={(e) => updateSettings({ 
                    super: { ...settings.super, div293Rate: (parseFloat(e.target.value) || 15) / 100 } 
                  })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Division 293 Threshold ($)
              </label>
              <input
                type="number"
                value={settings.super?.div293Threshold ?? 250000}
                onChange={(e) => updateSettings({ 
                  super: { ...settings.super, div293Threshold: parseInt(e.target.value) || 250000 } 
                })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-gray-500 mt-1">
                Additional 15% tax applies when income + concessional contributions exceeds this threshold
              </p>
            </div>

            {/* Employer SG Settings */}
            <div className="mt-6 pt-4 border-t border-purple-200">
              <h4 className="text-sm font-medium text-purple-700 mb-3">Employer Super Guarantee</h4>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Employer SG Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={(settings.super?.employerSgRate ?? 0.115) * 100}
                    onChange={(e) => updateSettings({ 
                      super: { ...settings.super, employerSgRate: (parseFloat(e.target.value) || 11.5) / 100 } 
                    })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Current mandatory employer SG rate (11.5% as of 2024-25)
                  </p>
                </div>
                <div className="flex items-start pt-6">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.super?.autoCreateEmployerSg ?? true}
                      onChange={(e) => updateSettings({ 
                        super: { ...settings.super, autoCreateEmployerSg: e.target.checked } 
                      })}
                      className="h-4 w-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                    />
                    <span className="text-sm text-gray-700">Auto-create employer SG for salary income</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Source Configuration */}
            <div className="mt-6 pt-4 border-t border-purple-200">
              <h4 className="text-sm font-medium text-purple-700 mb-3">Contribution Source Defaults</h4>
              <p className="text-xs text-gray-500 mb-3">
                Configure default behavior for each contribution source. These defaults are applied when adding new super contribution events.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-600 border-b">
                      <th className="py-2 pr-2">Source</th>
                      <th className="py-2 px-2">Default Type</th>
                      <th className="py-2 pl-2">Reduces Income</th>
                    </tr>
                  </thead>
                  <tbody>
                    {defaultSourceConfigs.map((defaultConfig) => {
                      const currentConfigs = settings.super?.sourceConfigs ?? [];
                      const currentConfig = currentConfigs.find((c) => c.source === defaultConfig.source) ?? defaultConfig;
                      
                      const updateSourceConfig = (updates: Partial<SuperContributionSourceConfig>) => {
                        const newConfigs = [...currentConfigs];
                        const existingIndex = newConfigs.findIndex((c) => c.source === defaultConfig.source);
                        const updatedConfig = { ...currentConfig, ...updates };
                        
                        if (existingIndex >= 0) {
                          newConfigs[existingIndex] = updatedConfig;
                        } else {
                          newConfigs.push(updatedConfig);
                        }
                        
                        updateSettings({
                          super: { ...settings.super, sourceConfigs: newConfigs }
                        });
                      };
                      
                      return (
                        <tr key={defaultConfig.source} className="border-b border-gray-100">
                          <td className="py-2 pr-2 text-gray-700">{currentConfig.label}</td>
                          <td className="py-2 px-2">
                            <select
                              value={currentConfig.defaultContributionType}
                              onChange={(e) => updateSourceConfig({ 
                                defaultContributionType: e.target.value as 'concessional' | 'nonConcessional' | 'capExempt'
                              })}
                              className="w-full px-2 py-1 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-purple-500"
                            >
                              <option value="concessional">Concessional</option>
                              <option value="nonConcessional">Non-Concessional</option>
                              <option value="capExempt">Cap-Exempt</option>
                            </select>
                          </td>
                          <td className="py-2 pl-2 text-center">
                            <input
                              type="checkbox"
                              checked={currentConfig.defaultReducesAssessableIncome}
                              onChange={(e) => updateSourceConfig({ 
                                defaultReducesAssessableIncome: e.target.checked 
                              })}
                              className="h-4 w-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default App;
