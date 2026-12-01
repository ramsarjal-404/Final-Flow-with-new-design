import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button, Checkbox, ConfirmDialog, EmptyState, Icon, IconButton, KeyValues, Modal, NumberField, PasswordField, RadioGroup, SearchSelect,
  SelectField, SetCard, TextField, ToneTag, useToast,
} from '../../../ui';
import { ACTION_LABEL, canRun, ds$, dsStore, stampNow } from './store';
import type { AgentAction, AuditRule, FileServer } from './store';
import { ActionPane, ConsoleChrome, InfoTip, MiniTable, Note, StatusRunView, WizardFooter, WizardFrame, useInvalid } from './parts';
import type { PaneItem } from './parts';
import AddServerWizard from './AddServerWizard';
import { AgentActionDialog, PropertiesDialog } from './ActionDialogs';
import { RuleEditor } from './AuditRules';
import { agentTone, saveNewServers } from './FileServers';

/* SCR-SDS-03 File Server - <name>, SCR-SDS-04 missing state, DLG-SDS-17/18/19. */

const PANE: PaneItem[] = [
  { id: 'install', label: 'Install agent', icon: 'download' },
  { id: 'uninstall', label: 'Uninstall agent', icon: 'x' },
  { id: 'start', label: 'Start auditing', icon: 'play' },
  { id: 'stop', label: 'Stop auditing', icon: 'pause' },
  { id: 'update', label: 'Update agent', icon: 'refresh' },
  { id: 'dbwizard', label: 'Database Wizard', icon: 'database' },
  { id: 'advance', label: 'Advance settings', icon: 'sliders' },
];
const LIST = '/settings/add-data-source/file-server';

type View = null | { k: 'add' } | { k: 'db' } | { k: 'rule'; editId?: string };

export default function ServerDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const servers = dsStore.use((s) => s.servers);
  const rules = dsStore.use((s) => s.rules);
  const s = servers.find((x) => x.id === id);
  const [view, setView] = useState<View>(null);
  const [pane, setPane] = useState<string | null>(null);
  const [action, setAction] = useState<AgentAction | null>(null);
  const [edit, setEdit] = useState(false);
  const [advance, setAdvance] = useState(false);
  const [del, setDel] = useState(false);
  const [open, setOpen] = useState<string[]>([]);

  if (!s) {
    // SCR-SDS-04 (GAP-SDS-06 intended: keep the console chrome so the rail stays reachable).
    return (
      <ConsoleChrome current="list" title="File Server" crumbs={[{ label: 'All file server', to: LIST }]}>
        <section className="lf-card tablecard" style={{ minHeight: 360 }}>
          <EmptyState icon="server" title="This file server isn't in the list any more."
            action={<Button variant="primary" onClick={() => nav(LIST)}>All file servers</Button>} />
        </section>
      </ConsoleChrome>
    );
  }

  const mine = rules.filter((r) => r.servers.includes(s.name));

  if (view?.k === 'add') {
    return (
      <AddServerWizard type="windows" onClose={() => setView(null)}
        onFinish={(list) => { saveNewServers(list, false, toast); setView(null); nav(`${LIST}/${list[0].id}`); }} />
    );
  }
  if (view?.k === 'db') return <DatabaseWizard server={s} onClose={() => setView(null)} />;
  if (view?.k === 'rule') {
    return (
      <RuleEditor editId={view.editId} presetServers={view.editId ? undefined : [s.name]} onClose={() => setView(null)}
        onSaved={(r: AuditRule) => {
          const cur = dsStore.get().servers.find((x) => x.id === s.id);
          if (cur && r.servers.includes(cur.name) && cur.auditStatus === 'Auditing Stopped' && cur.agentStatus === 'Installed') {
            ds$.patchServers([cur.id], () => ({ auditStatus: 'Auditing Started', lastUpdate: stampNow() }));
          }
          setView(null);
        }} />
    );
  }

  const onPane = (pid: string) => {
    if (pid === 'dbwizard') { setView({ k: 'db' }); return; }
    if (pid === 'advance') { setPane(pid); setAdvance(true); return; }
    const a = pid as AgentAction;
    if (!canRun(a, s)) {
      toast({ variant: 'info', title: 'Not available', message: `${ACTION_LABEL[a]} isn't available while the agent is ${s.agentStatus.toLowerCase()} and ${s.auditStatus.toLowerCase()}.` });
      return;
    }
    setPane(pid); setAction(a);
  };
  const dash = (x: string) => (x ? x : '-');

  return (
    <ConsoleChrome current="list" title={`File Server - ${s.name}`} crumbs={[{ label: 'All file server', to: LIST }, { label: s.name }]}
      actions={<>
        <Button variant="danger" icon="trash" onClick={() => setDel(true)}>Delete</Button>
        <Button icon="edit" onClick={() => setEdit(true)}>Edit</Button>
        <Button variant="primary" icon="plus" onClick={() => setView({ k: 'add' })}>Add file server</Button>
      </>}>
      <div className="add-data-source-switch">
        <SearchSelect label="File Server" value={s.id} options={servers.map((x) => ({ value: x.id, label: x.name }))} ariaLabel="Switch file server"
          onChange={(v) => { if (v !== s.id) nav(`${LIST}/${v}`); }} />
      </div>
      <div className="add-data-source-body">
        <ActionPane items={PANE} current={pane} onPick={onPane} />
        <div className="stack">
          <div className="add-data-source-panels">
            <SetCard title="Agent management">
              <KeyValues items={[
                { label: 'File server name', value: s.name },
                { label: 'Domain Name', value: s.domain },
                { label: 'Agent status', value: <ToneTag tone={agentTone(s.agentStatus)}>{s.agentStatus}</ToneTag> },
                { label: 'Audit status', value: s.auditStatus + (mine.length ? '' : ' (No Rule Applied)') },
                { label: 'Last agent update', value: s.lastUpdate, wide: true },
              ]} />
            </SetCard>
            <SetCard title="Database management">
              <KeyValues items={[
                { label: 'PostgreSQL server', value: dash(s.sqlServer) },
                { label: 'Database name', value: dash(s.database) },
                { label: 'SSL', value: SSL_LABEL[s.sslMode ?? 'require'] ?? s.sslMode },
                { label: 'Authentication mode', value: s.authMode },
                { label: 'Time gap', value: String(s.timeGap) },
                { label: 'Pattern mode', value: s.patternMode ? 'ON' : 'OFF' },
                { label: 'Data insertion', value: s.dataInsertion },
              ]} />
            </SetCard>
          </div>
          <SetCard title="Rule management" actions={<Button size="sm" icon="plus" onClick={() => setView({ k: 'rule' })}>Add rule</Button>}>
            <MiniTable label="Rules applied to this file server"
              head={<><th>Rule Name</th><th>Users</th><th>Assigned Policies</th><th>Rule Status</th><th>Priority</th><th style={{ width: 80 }}>Actions</th></>}>
              {mine.length === 0 ? <tr className="add-data-source-empty-row"><td colSpan={6}>No rule applied. Click Add Rule to apply one.</td></tr>
                : mine.map((r) => {
                  const ex = open.includes(r.id);
                  return (
                    <Fragment key={r.id}>
                      <tr className="lf-row" style={{ cursor: 'default' }}>
                        <td><button type="button" className="add-data-source-expand" aria-expanded={ex} onClick={() => setOpen((o) => (ex ? o.filter((x) => x !== r.id) : [...o, r.id]))}>
                          <Icon name="chevron-right" size={14} />{r.name}</button></td>
                        <td>{r.users}</td><td>{r.policy}</td>
                        <td><ToneTag tone={r.enabled ? 'good' : 'bad'}>{r.enabled ? 'Enabled' : 'Disabled'}</ToneTag></td>
                        <td>{r.priority}</td>
                        <td><IconButton icon="edit" label={`Edit ${r.name}`} onClick={() => setView({ k: 'rule', editId: r.id })} /></td>
                      </tr>
                      {ex && (
                        <tr className="add-data-source-detail-line"><td colSpan={6}>
                          Applies to {r.servers.join(', ')}{r.targets.length ? ` · ${r.users}: ${r.targets.map((t) => t.name).join(', ')}` : ''}
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
            </MiniTable>
          </SetCard>
        </div>
      </div>

      {action && <AgentActionDialog key={action} action={action} fixedId={s.id} onClose={() => { setAction(null); setPane(null); }} />}
      {edit && <PropertiesDialog serverId={s.id} onClose={() => setEdit(false)} />}
      {advance && <AdvanceSettings server={s} onClose={() => { setAdvance(false); setPane(null); }} />}
      <ConfirmDialog open={del} onClose={() => setDel(false)} confirmLabel="Delete" title="Delete file server"
        message={`Remove ${s.name} from auditing? Its agent settings are discarded.`}
        onConfirm={() => {
          setDel(false);
          ds$.removeServers([s.id]);
          toast({ variant: 'success', title: 'File server removed', message: s.name });
          nav(LIST);
        }} />
    </ConsoleChrome>
  );
}

/* ---------------- DLG-SDS-17 Advance Settings ---------------- */
function AdvanceSettings({ server, onClose }: { server: FileServer; onClose: () => void }) {
  const toast = useToast();
  const [gap, setGap] = useState<number | ''>(server.timeGap);
  const [pattern, setPattern] = useState(server.patternMode);
  const [bad, setBad] = useState(false);
  const done = () => {
    if (gap === '' || !Number.isInteger(gap) || gap < 1 || gap > 3600) { setBad(true); toast({ variant: 'error', title: 'Time gap', message: 'Enter whole seconds between 1 and 3600.' }); return; }
    ds$.patchServers([server.id], () => ({ timeGap: gap, patternMode: pattern, lastUpdate: stampNow() }));
    toast({ variant: 'success', title: 'Advance settings saved', message: server.name });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Advance settings" icon="sliders" size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={done}>Done</Button></>}>
      <NumberField label="Define time gap to prevent duplicate entries" value={gap} min={1} max={3600} suffix="Seconds"
        error={bad ? ' ' : undefined} onChange={(v) => { setGap(v); setBad(false); }} />
      <Checkbox label="Delete and rename pattern mode" checked={pattern} onChange={setPattern} />
    </Modal>
  );
}

/* ---------------- DLG-SDS-18 Database Wizard (PostgreSQL audit database) ---------------- */
type Task = 'create' | 'modify' | 'vacuum' | 'analyze';
const TASKS: { value: Task; label: string; desc: string }[] = [
  { value: 'create', label: 'Create database', desc: 'Creates a new PostgreSQL database for Lepide DSP for File Server.' },
  { value: 'modify', label: 'Modify database', desc: 'Points the file server at another existing database.' },
  { value: 'vacuum', label: 'Reclaim space (VACUUM)', desc: 'Releases the space left by deleted and updated audit rows so it can be reused.' },
  { value: 'analyze', label: 'Update statistics (ANALYZE)', desc: 'Refreshes the statistics PostgreSQL uses to plan queries, so reports stay fast.' },
];
const SSL_LABEL: Record<string, string> = { require: 'Require', 'verify-full': 'Verify certificate', disable: 'Off' };
const isPgName = (n: string) => /^[a-z_][a-z0-9_]{0,62}$/.test(n);
const PG_NAME_RULE = 'Use lowercase letters, numbers and _, starting with a letter or _ (up to 63 characters).';
/** "host:port" → its two parts (a value without a port uses PostgreSQL's 5432). */
const splitHost = (v: string) => { const i = v.lastIndexOf(':'); return i > 0 ? [v.slice(0, i), v.slice(i + 1)] : [v, '5432']; };

function DatabaseWizard({ server, onClose }: { server: FileServer; onClose: () => void }) {
  const toast = useToast();
  const [task, setTask] = useState<Task>('create');
  const [step, setStep] = useState(0);
  const [host, setHost] = useState(splitHost(server.sqlServer)[0]);
  const [port, setPort] = useState(splitHost(server.sqlServer)[1]);
  const [insert, setInsert] = useState('Yes');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [ssl, setSsl] = useState(server.sslMode ?? 'require');
  const [db, setDb] = useState('');
  const [connT, setConnT] = useState<number | ''>(120); const [queryT, setQueryT] = useState<number | ''>(120);
  const [owner, setOwner] = useState(''); const [tablespace, setTablespace] = useState('');
  const [runDone, setRunDone] = useState(false);
  const v = useInvalid();
  const t = TASKS.find((x) => x.value === task)!;
  const needsDb = task === 'create' || task === 'modify';
  const steps = ['Database Wizard', 'Connect to Server', ...(task === 'create' ? ['Database Settings'] : []), 'Database task'];
  const cur = steps[step];
  const onStatus = cur === 'Database task';
  const fail = (keys: string[], message: string) => { v.mark(keys); toast({ variant: 'error', title: 'Check the fields', message }); return false; };
  const target = `${host.trim()}:${port.trim()}`;

  const validate = () => {
    if (cur === 'Connect to Server') {
      if (!host.trim()) return fail(['host'], 'Enter the PostgreSQL host name or IP.');
      if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) return fail(['port'], 'Enter a port between 1 and 65535.');
      if (!user.trim() || !password) return fail([!user.trim() && 'user', !password && 'password'].filter(Boolean) as string[], 'Enter the PostgreSQL user name and password.');
      if (needsDb && !db.trim()) return fail(['db'], 'Enter the database name.');
      if (needsDb && !isPgName(db.trim())) return fail(['db'], PG_NAME_RULE);
      if (!(Number(connT) > 0) || !(Number(queryT) > 0)) return fail([!(Number(connT) > 0) && 'connT', !(Number(queryT) > 0) && 'queryT'].filter(Boolean) as string[], 'Time-outs must be positive seconds.');
    }
    if (cur === 'Database Settings') {
      if (owner.trim() && !isPgName(owner.trim())) return fail(['owner'], PG_NAME_RULE);
      if (tablespace.trim() && !isPgName(tablespace.trim())) return fail(['tablespace'], PG_NAME_RULE);
    }
    return true;
  };
  const finish = () => {
    if (needsDb) {
      ds$.patchServers([server.id], () => ({
        sqlServer: target, database: db.trim(), sslMode: ssl, authMode: 'Password',
        dataInsertion: insert === 'Yes' ? 'File Server' : 'Lepide Console', lastUpdate: stampNow(),
      }));
    } else ds$.patchServers([server.id], () => ({ lastUpdate: stampNow() }));
    toast({ variant: 'success', title: t.label, message: `Completed for ${server.name}.` });
    onClose();
  };

  let body: ReactNode;
  if (cur === 'Database Wizard') {
    body = (
      <>
        <h4 className="add-data-source-step-title">Welcome to the Database Wizard</h4>
        <p className="add-data-source-lead">Select desired database task and click "Next"</p>
        <RadioGroup ariaLabel="Database task" value={task} onChange={(x) => setTask(x as Task)} options={TASKS.map((x) => ({ value: x.value, label: x.label }))} />
        <div className="add-data-source-block"><h4>Description</h4><p>{t.desc}</p></div>
      </>
    );
  } else if (cur === 'Connect to Server') {
    body = (
      <>
        <h4 className="add-data-source-step-title">Connect to Server</h4>
        <p className="add-data-source-lead">Enter the PostgreSQL server, user name, password and database name, then click "Next"</p>
        <div className="add-data-source-two">
          <div className="add-data-source-inline">
            <TextField label="Host name/IP" value={host} maxLength={256} placeholder="e.g. pg01.corp.local" aria-invalid={v.inv('host')} onChange={(x) => { setHost(x); v.clear('host'); }} />
            <TextField className="add-data-source-port" label="Port" value={port} maxLength={5} inputMode="numeric" aria-invalid={v.inv('port')} onChange={(x) => { setPort(x.replace(/\D/g, '')); v.clear('port'); }} />
          </div>
          <SelectField label={<span className="row" style={{ gap: 6 }}>Insert data from file server directly<InfoTip text="The agent on the file server writes audit data straight to PostgreSQL, so it must be able to reach the host and port." /></span>}
            value={insert} options={['Yes', 'No']} onChange={setInsert} />
        </div>
        <div className="add-data-source-two">
          <TextField label="User Name" value={user} maxLength={63} aria-invalid={v.inv('user')} onChange={(x) => { setUser(x); v.clear('user'); }} />
          <PasswordField label="Password" value={password} maxLength={256} aria-invalid={v.inv('password')} onChange={(x) => { setPassword(x); v.clear('password'); }} autoComplete="new-password" />
        </div>
        <div className="add-data-source-two">
          <SelectField label="SSL" value={ssl} onChange={setSsl}
            options={[{ value: 'require', label: 'Require (Recommended)' }, { value: 'verify-full', label: 'Verify certificate' }, { value: 'disable', label: 'Off' }]} />
          {needsDb && <TextField label="Database" value={db} placeholder="lepide_audit" maxLength={63} aria-invalid={v.inv('db')}
            help="Lowercase letters, numbers and _ (up to 63 characters)." onChange={(x) => { setDb(x); v.clear('db'); }} />}
        </div>
        <h4 className="add-data-source-sub">Change Connection properties</h4>
        <div className="add-data-source-inline">
          <NumberField label="Connection time-out" value={connT} min={0} suffix="seconds" error={v.inv('connT') ? ' ' : undefined} onChange={(x) => { setConnT(x); v.clear('connT'); }} />
          <NumberField label="Query time-out" value={queryT} min={0} suffix="seconds" error={v.inv('queryT') ? ' ' : undefined} onChange={(x) => { setQueryT(x); v.clear('queryT'); }} />
          <Button onClick={() => { setConnT(120); setQueryT(120); }}>Reset all</Button>
        </div>
      </>
    );
  } else if (cur === 'Database Settings') {
    body = (
      <>
        <h4 className="add-data-source-step-title">Database Settings</h4>
        <p className="add-data-source-lead">Choose who owns the new database and where it is stored, then click "Next"</p>
        <div className="add-data-source-two">
          <TextField label="Owner" note="optional" value={owner} placeholder={user.trim() || 'The signed-in user'} maxLength={63}
            aria-invalid={v.inv('owner')} help="The PostgreSQL role that owns the database. Defaults to the user you connect with." onChange={(x) => { setOwner(x); v.clear('owner'); }} />
          <TextField label="Tablespace" note="optional" value={tablespace} placeholder="pg_default" maxLength={63}
            aria-invalid={v.inv('tablespace')} help="Where the database's files live on the server. Leave empty for the default." onChange={(x) => { setTablespace(x); v.clear('tablespace'); }} />
        </div>
        <Note lead="Note:" sep=" ">The database is created with UTF8 encoding. PostgreSQL grows its files as needed, so no initial size is set.</Note>
      </>
    );
  } else {
    body = (
      <>
        <h4 className="add-data-source-step-title">Database task</h4>
        <StatusRunView tasks={[`${t.label}${needsDb ? ` ${db.trim()}` : ''} on ${target}`]} onDone={() => setRunDone(true)} />
      </>
    );
  }

  return (
    <WizardFrame root="File Server" crumb={`${server.name} / Database Wizard`} steps={steps} step={step} onClose={onClose} busy={onStatus}
      footer={<WizardFooter onBack={() => { v.mark([]); setStep((x) => x - 1); }} backDisabled={step === 0 || onStatus} onCancel={onClose} cancelDisabled={onStatus}
        onNext={onStatus ? finish : () => { if (validate()) { v.mark([]); setStep((x) => x + 1); } }} nextLabel={onStatus ? 'Finish' : 'Next'} nextDisabled={onStatus && !runDone} />}>
      {body}
    </WizardFrame>
  );
}
