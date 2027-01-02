/// CRM on mobile: leads, deals (opportunities), activities and follow-ups (featureslist §4.1);
/// mirrors the tenant API under /crm.
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double? _numOrNull(dynamic v) => v == null ? null : (v is num ? v.toDouble() : double.tryParse(v.toString()));

double _num(dynamic v) => _numOrNull(v) ?? 0;

DateTime? _date(dynamic v) => v == null ? null : DateTime.tryParse(v.toString())?.toLocal();

/// "2026-12-31" from a date or a timestamp.
String? _day(dynamic v) {
  final s = _str(v);
  if (s == null) return null;
  return s.length >= 10 ? s.substring(0, 10) : s;
}

List<String> _strings(dynamic v) => v is List ? v.map((e) => e.toString()).toList() : const [];

// ── Leads ───────────────────────────────────────────────────────────────────

const leadStatusLabel = <String, String>{
  'new': 'New',
  'contacted': 'Contacted',
  'qualified': 'Qualified',
  'converted': 'Converted',
  'lost': 'Lost',
};

/// Status moves a person can make by hand (the server's crm.rules.ts); converting and losing have their own actions.
const _manualMoves = <String, List<String>>{
  'new': ['contacted', 'qualified'],
  'contacted': ['new', 'qualified'],
  'qualified': ['new', 'contacted'],
  'converted': [],
  'lost': ['new', 'contacted', 'qualified'],
};

/// The statuses a lead in [from] can be moved to by hand.
List<String> leadStatusMoves(String from) => _manualMoves[from] ?? const [];

class Lead {
  final String id;
  final String code;
  final String title;
  final String? personName;
  final String? companyName;
  final String? jobTitle;
  final String? email;
  final String? phone;
  final String? mobile;
  final String? city;
  final String? sourceId;
  final String? sourceName;
  final String? ownerId;
  final String? ownerName;
  final String status;
  final String? need;
  final double? budget;
  final String? timeline;
  final String? decisionMaker;
  final double? expectedRevenue;
  final String? lostReasonName;
  final String? lostNote;
  final String? convertedContactId;
  final String? convertedContactName;
  final String? convertedOpportunityId;
  final String? convertedOpportunityName;
  final List<String> tags;
  final String? notes;
  final bool isActive;
  final DateTime? nextActivityAt;
  final DateTime? lastContactAt;
  final String? lastContactChannel;
  final int contactCount;

  const Lead({
    required this.id,
    required this.code,
    required this.title,
    this.personName,
    this.companyName,
    this.jobTitle,
    this.email,
    this.phone,
    this.mobile,
    this.city,
    this.sourceId,
    this.sourceName,
    this.ownerId,
    this.ownerName,
    this.status = 'new',
    this.need,
    this.budget,
    this.timeline,
    this.decisionMaker,
    this.expectedRevenue,
    this.lostReasonName,
    this.lostNote,
    this.convertedContactId,
    this.convertedContactName,
    this.convertedOpportunityId,
    this.convertedOpportunityName,
    this.tags = const [],
    this.notes,
    this.isActive = true,
    this.nextActivityAt,
    this.lastContactAt,
    this.lastContactChannel,
    this.contactCount = 0,
  });

  /// "Sara · Abebe Trading", or "—" when nobody is named.
  String get who {
    final parts = [personName, companyName].whereType<String>().where((s) => s.isNotEmpty).toList();
    return parts.isEmpty ? '—' : parts.join(' · ');
  }

  bool get isOpen => status == 'new' || status == 'contacted' || status == 'qualified';

  String get statusLabel => leadStatusLabel[status] ?? status;

  factory Lead.fromJson(Map<String, dynamic> j) => Lead(
        id: j['id']?.toString() ?? '',
        code: j['code']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        personName: _str(j['person_name']),
        companyName: _str(j['company_name']),
        jobTitle: _str(j['job_title']),
        email: _str(j['email']),
        phone: _str(j['phone']),
        mobile: _str(j['mobile']),
        city: _str(j['city']),
        sourceId: _str(j['source_id']),
        sourceName: _str(j['source_name']),
        ownerId: _str(j['owner_id']),
        ownerName: _str(j['owner_name']),
        status: j['status']?.toString() ?? 'new',
        need: _str(j['need']),
        budget: _numOrNull(j['budget']),
        timeline: _str(j['timeline']),
        decisionMaker: _str(j['decision_maker']),
        expectedRevenue: _numOrNull(j['expected_revenue']),
        lostReasonName: _str(j['lost_reason_name']),
        lostNote: _str(j['lost_note']),
        convertedContactId: _str(j['converted_contact_id']),
        convertedContactName: _str(j['converted_contact_name']),
        convertedOpportunityId: _str(j['converted_opportunity_id']),
        convertedOpportunityName: _str(j['converted_opportunity_name']),
        tags: _strings(j['tags']),
        notes: _str(j['notes']),
        isActive: j['is_active'] != false,
        nextActivityAt: _date(j['next_activity_at']),
        lastContactAt: _date(j['last_contact_at']),
        lastContactChannel: _str(j['last_contact_channel']),
        contactCount: _num(j['contact_count']).toInt(),
      );
}

/// What the lead form sends: only the fields the server accepts (CreateLeadDto / UpdateLeadDto).
/// Blank text is sent as null so a cleared field is cleared on the server.
Map<String, dynamic> leadBody({
  required String title,
  String personName = '',
  String companyName = '',
  String jobTitle = '',
  String phone = '',
  String mobile = '',
  String email = '',
  String city = '',
  String? sourceId,
  String need = '',
  String budget = '',
  String timeline = '',
  String decisionMaker = '',
  String expectedRevenue = '',
  String notes = '',
}) {
  String? t(String v) => v.trim().isEmpty ? null : v.trim();
  double? n(String v) => v.trim().isEmpty ? null : double.tryParse(v.trim().replaceAll(',', ''));
  return {
    'title': title.trim(),
    'person_name': t(personName),
    'company_name': t(companyName),
    'job_title': t(jobTitle),
    'phone': t(phone),
    'mobile': t(mobile),
    'email': t(email),
    'city': t(city),
    'source_id': sourceId,
    'need': t(need),
    'budget': n(budget),
    'timeline': t(timeline),
    'decision_maker': t(decisionMaker),
    'expected_revenue': n(expectedRevenue),
    'notes': t(notes),
  };
}

/// What is wrong with the lead form, or null.
String? leadFormProblem({required String title, String email = '', String budget = '', String expectedRevenue = ''}) {
  if (title.trim().isEmpty) return 'Say what they want (the lead title)';
  if (email.trim().isNotEmpty && !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email.trim())) return 'That email does not look right';
  for (final v in [budget, expectedRevenue]) {
    if (v.trim().isEmpty) continue;
    final n = double.tryParse(v.trim().replaceAll(',', ''));
    if (n == null || n < 0) return 'Amounts are numbers of 0 or more';
  }
  return null;
}

// ── Deals ───────────────────────────────────────────────────────────────────

class Deal {
  final String id;
  final String code;
  final String name;
  final String? contactId;
  final String? contactName;
  final String? personId;
  final String? personName;
  final String pipelineId;
  final String? pipelineName;
  final String stageId;
  final String? stageName;
  final double stageProbability;
  final String? ownerId;
  final String? ownerName;
  final double expectedRevenue;
  final String currency;
  final double? probability;
  final double effectiveProbability;
  final double weightedRevenue;
  final String? expectedCloseDate;
  final String status;
  final String? lostReasonName;
  final String? lostNote;
  final String? leadId;
  final String? leadCode;
  final String? sourceName;
  final String? notes;
  final bool isActive;
  final int daysInStage;
  final bool isStuck;
  final DateTime? nextActivityAt;
  final DateTime? lastContactAt;
  final String? lastContactChannel;
  final int contactCount;

  const Deal({
    required this.id,
    required this.code,
    required this.name,
    this.contactId,
    this.contactName,
    this.personId,
    this.personName,
    required this.pipelineId,
    this.pipelineName,
    required this.stageId,
    this.stageName,
    this.stageProbability = 0,
    this.ownerId,
    this.ownerName,
    this.expectedRevenue = 0,
    this.currency = 'ETB',
    this.probability,
    this.effectiveProbability = 0,
    this.weightedRevenue = 0,
    this.expectedCloseDate,
    this.status = 'open',
    this.lostReasonName,
    this.lostNote,
    this.leadId,
    this.leadCode,
    this.sourceName,
    this.notes,
    this.isActive = true,
    this.daysInStage = 0,
    this.isStuck = false,
    this.nextActivityAt,
    this.lastContactAt,
    this.lastContactChannel,
    this.contactCount = 0,
  });

  bool get isOpen => status == 'open';

  /// "Abebe Trading · Sara", or the person alone.
  String get customer => [contactName, personName].whereType<String>().where((s) => s.isNotEmpty).join(' · ');

  factory Deal.fromJson(Map<String, dynamic> j) => Deal(
        id: j['id']?.toString() ?? '',
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        contactId: _str(j['contact_id']),
        contactName: _str(j['contact_name']),
        personId: _str(j['person_id']),
        personName: _str(j['person_name']),
        pipelineId: j['pipeline_id']?.toString() ?? '',
        pipelineName: _str(j['pipeline_name']),
        stageId: j['stage_id']?.toString() ?? '',
        stageName: _str(j['stage_name']),
        stageProbability: _num(j['stage_probability']),
        ownerId: _str(j['owner_id']),
        ownerName: _str(j['owner_name']),
        expectedRevenue: _num(j['expected_revenue']),
        currency: _str(j['currency']) ?? 'ETB',
        probability: _numOrNull(j['probability']),
        effectiveProbability: _num(j['effective_probability']),
        weightedRevenue: _num(j['weighted_revenue']),
        expectedCloseDate: _day(j['expected_close_date']),
        status: j['status']?.toString() ?? 'open',
        lostReasonName: _str(j['lost_reason_name']),
        lostNote: _str(j['lost_note']),
        leadId: _str(j['lead_id']),
        leadCode: _str(j['lead_code']),
        sourceName: _str(j['source_name']),
        notes: _str(j['notes']),
        isActive: j['is_active'] != false,
        daysInStage: _num(j['days_in_stage']).toInt(),
        isStuck: j['is_stuck'] == true,
        nextActivityAt: _date(j['next_activity_at']),
        lastContactAt: _date(j['last_contact_at']),
        lastContactChannel: _str(j['last_contact_channel']),
        contactCount: _num(j['contact_count']).toInt(),
      );
}

/// A deal's health, as on the web board: won, lost, late (a step past due or past the close date),
/// needs a next step (nothing planned, or stuck in its stage) or on track.
enum DealHealth { onTrack, attention, late, won, lost }

const dealHealthLabel = <DealHealth, String>{
  DealHealth.onTrack: 'On track',
  DealHealth.attention: 'Needs a next step',
  DealHealth.late: 'Late',
  DealHealth.won: 'Won',
  DealHealth.lost: 'Lost',
};

DealHealth dealHealth(Deal d, {DateTime? now}) {
  final at = now ?? DateTime.now();
  if (d.status == 'won') return DealHealth.won;
  if (d.status == 'lost') return DealHealth.lost;
  final today = _ymd(at);
  final pastClose = d.expectedCloseDate != null && d.expectedCloseDate!.compareTo(today) < 0;
  if ((d.nextActivityAt != null && d.nextActivityAt!.isBefore(at)) || pastClose) return DealHealth.late;
  if (d.nextActivityAt == null || d.isStuck) return DealHealth.attention;
  return DealHealth.onTrack;
}

String _ymd(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The date part (YYYY-MM-DD) the server expects for a close date.
String ymd(DateTime d) => _ymd(d);

/// What the deal form sends (CreateOpportunityDto / UpdateOpportunityDto).
Map<String, dynamic> dealBody({
  required String name,
  String? contactId,
  String? personId,
  String expectedRevenue = '',
  String probability = '',
  String? expectedCloseDate,
  String notes = '',
  String? pipelineId,
  String? stageId,
}) {
  double? n(String v) => v.trim().isEmpty ? null : double.tryParse(v.trim().replaceAll(',', ''));
  return {
    'name': name.trim(),
    'contact_id': contactId,
    'person_id': personId,
    'expected_revenue': n(expectedRevenue) ?? 0,
    'probability': n(probability),
    'expected_close_date': expectedCloseDate,
    'notes': notes.trim().isEmpty ? null : notes.trim(),
    'pipeline_id': ?pipelineId,
    'stage_id': ?stageId,
  };
}

String? dealFormProblem({required String name, String expectedRevenue = '', String probability = ''}) {
  if (name.trim().isEmpty) return 'Name the deal';
  if (expectedRevenue.trim().isNotEmpty) {
    final n = double.tryParse(expectedRevenue.trim().replaceAll(',', ''));
    if (n == null || n < 0) return 'Expected revenue is a number of 0 or more';
  }
  if (probability.trim().isNotEmpty) {
    final p = double.tryParse(probability.trim());
    if (p == null || p < 0 || p > 100) return 'Probability is between 0 and 100';
  }
  return null;
}

class Stage {
  final String id;
  final String pipelineId;
  final String name;
  final double probability;
  final bool isWon;
  final bool isLost;
  final int sortOrder;
  final bool isActive;

  const Stage({
    required this.id,
    required this.pipelineId,
    required this.name,
    this.probability = 0,
    this.isWon = false,
    this.isLost = false,
    this.sortOrder = 0,
    this.isActive = true,
  });

  factory Stage.fromJson(Map<String, dynamic> j) => Stage(
        id: j['id']?.toString() ?? '',
        pipelineId: j['pipeline_id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        probability: _num(j['probability']),
        isWon: j['is_won'] == true,
        isLost: j['is_lost'] == true,
        sortOrder: _num(j['sort_order']).toInt(),
        isActive: j['is_active'] != false,
      );
}

class Pipeline {
  final String id;
  final String name;
  final bool isDefault;
  final List<Stage> stages;

  const Pipeline({required this.id, required this.name, this.isDefault = false, this.stages = const []});

  /// The stages a deal can be moved to by hand: active, in order, without the lost stage (losing needs a reason).
  List<Stage> get movableStages => (stages.where((s) => s.isActive && !s.isLost).toList()..sort((a, b) => a.sortOrder.compareTo(b.sortOrder)));

  factory Pipeline.fromJson(Map<String, dynamic> j) {
    final stages = j['stages'];
    return Pipeline(
      id: j['id']?.toString() ?? '',
      name: j['name']?.toString() ?? '',
      isDefault: j['is_default'] == true,
      stages: stages is List ? stages.whereType<Map<String, dynamic>>().map(Stage.fromJson).toList() : const [],
    );
  }
}

/// The pipeline new deals go to: the default one, else the first.
Pipeline? defaultPipeline(List<Pipeline> pipelines) {
  if (pipelines.isEmpty) return null;
  return pipelines.firstWhere((p) => p.isDefault, orElse: () => pipelines.first);
}

/// A lead source or a lost reason.
class CrmListItem {
  final String id;
  final String name;

  const CrmListItem({required this.id, required this.name});

  factory CrmListItem.fromJson(Map<String, dynamic> j) => CrmListItem(id: j['id']?.toString() ?? '', name: j['name']?.toString() ?? '');
}

// ── Activities ──────────────────────────────────────────────────────────────

const activityTypes = <(String, String)>[('call', 'Call'), ('meeting', 'Meeting'), ('email', 'Email'), ('visit', 'Visit'), ('todo', 'To-do')];

String activityTypeLabel(String t) => activityTypes.firstWhere((e) => e.$1 == t, orElse: () => (t, t)).$2;

class CrmActivity {
  final String id;
  final String activityType;
  final String subject;
  final String? notes;
  final DateTime dueAt;
  final int? durationMinutes;
  final String assignedTo;
  final String? assignedToName;
  final String? relatedType;
  final String? relatedId;
  final String? relatedName;
  final DateTime? doneAt;
  final String? outcome;

  const CrmActivity({
    required this.id,
    required this.activityType,
    required this.subject,
    this.notes,
    required this.dueAt,
    this.durationMinutes,
    required this.assignedTo,
    this.assignedToName,
    this.relatedType,
    this.relatedId,
    this.relatedName,
    this.doneAt,
    this.outcome,
  });

  factory CrmActivity.fromJson(Map<String, dynamic> j) => CrmActivity(
        id: j['id']?.toString() ?? '',
        activityType: j['activity_type']?.toString() ?? 'todo',
        subject: j['subject']?.toString() ?? '',
        notes: _str(j['notes']),
        dueAt: _date(j['due_at']) ?? DateTime.now(),
        durationMinutes: _numOrNull(j['duration_minutes'])?.toInt(),
        assignedTo: j['assigned_to']?.toString() ?? '',
        assignedToName: _str(j['assigned_to_name']),
        relatedType: _str(j['related_type']),
        relatedId: _str(j['related_id']),
        relatedName: _str(j['related_name']),
        doneAt: _date(j['done_at']),
        outcome: _str(j['outcome']),
      );
}

/// Where an activity falls for the person looking at it: done, overdue, today or upcoming.
String activityState(CrmActivity a, {DateTime? now}) {
  if (a.doneAt != null) return 'done';
  final at = now ?? DateTime.now();
  final start = DateTime(at.year, at.month, at.day);
  final end = start.add(const Duration(days: 1));
  if (a.dueAt.isBefore(start)) return 'overdue';
  if (a.dueAt.isBefore(end)) return a.dueAt.isBefore(at) ? 'overdue' : 'today';
  return 'upcoming';
}

class ActivitySummary {
  final int overdue;
  final int today;
  final int upcoming;

  const ActivitySummary({this.overdue = 0, this.today = 0, this.upcoming = 0});

  factory ActivitySummary.fromJson(Map<String, dynamic> j) =>
      ActivitySummary(overdue: _num(j['overdue']).toInt(), today: _num(j['today']).toInt(), upcoming: _num(j['upcoming']).toInt());
}

/// What the activity form sends (CreateActivityDto / UpdateActivityDto).
Map<String, dynamic> activityBody({
  required String activityType,
  required String subject,
  required DateTime dueAt,
  String notes = '',
  String? assignedTo,
  String? relatedType,
  String? relatedId,
  int? reminderMinutes,
}) =>
    {
      'activity_type': activityType,
      'subject': subject.trim(),
      'due_at': dueAt.toUtc().toIso8601String(),
      'notes': notes.trim().isEmpty ? null : notes.trim(),
      'assigned_to': ?assignedTo,
      if (relatedType != null && relatedId != null) ...{'related_type': relatedType, 'related_id': relatedId},
      'reminder_minutes': reminderMinutes,
    };

// ── Follow-ups ──────────────────────────────────────────────────────────────

const followUpChannels = <(String, String)>[
  ('call', 'Call'), ('meeting', 'Meeting'), ('visit', 'Visit'), ('email', 'Email'),
  ('telegram', 'Telegram'), ('whatsapp', 'WhatsApp'), ('sms', 'SMS'), ('note', 'Note'),
];

String channelLabel(String? c) => c == null ? '' : followUpChannels.firstWhere((e) => e.$1 == c, orElse: () => (c, c)).$2;

/// A planned next step logged with a follow-up.
class NextStep {
  final String activityType;
  final String subject;
  final DateTime dueAt;
  final String? assignedTo;

  const NextStep({required this.activityType, required this.subject, required this.dueAt, this.assignedTo});
}

/// What the follow-up form sends (LogFollowUpDto). A note has no direction, length or person;
/// the time is sent only when it was changed (backdated).
Map<String, dynamic> followUpBody({
  required String channel,
  required String outcome,
  String direction = 'outbound',
  String duration = '',
  String withWhom = '',
  DateTime? occurredAt,
  NextStep? next,
  DateTime? now,
}) {
  final isNote = channel == 'note';
  final minutes = int.tryParse(duration.trim());
  final at = now ?? DateTime.now();
  return {
    'channel': channel,
    'outcome': outcome.trim(),
    if (!isNote) 'direction': direction,
    if (!isNote && minutes != null && minutes > 0) 'duration_minutes': minutes,
    if (!isNote && withWhom.trim().isNotEmpty) 'with_whom': withWhom.trim(),
    if (occurredAt != null && occurredAt.difference(at).inMinutes.abs() > 2) 'occurred_at': occurredAt.toUtc().toIso8601String(),
    if (next != null && !isNote)
      'next': {
        'activity_type': next.activityType,
        'subject': next.subject.trim(),
        'due_at': next.dueAt.toUtc().toIso8601String(),
        'assigned_to': ?next.assignedTo,
      },
  };
}

/// What is wrong with the follow-up form, or null.
String? followUpProblem({required String channel, required String outcome, DateTime? occurredAt, NextStep? next, DateTime? now}) {
  final at = now ?? DateTime.now();
  if (outcome.trim().isEmpty) return channel == 'note' ? 'Write the note' : 'Write what came out of it';
  if (occurredAt != null && occurredAt.isAfter(at.add(const Duration(minutes: 5)))) {
    return 'Log what already happened; plan future contacts as the next step';
  }
  if (next != null && channel != 'note' && next.subject.trim().isEmpty) return 'Write the next step, or switch it off';
  return null;
}

/// One logged contact or note (GET /crm/leads|opportunities/:id/follow-ups).
class FollowUpEvent {
  final String id;
  final String eventType;
  final String? summary;
  final String? channel;
  final String? direction;
  final String? outcome;
  final String? withWhom;
  final int? durationMinutes;
  final int? sequence;
  final DateTime? occurredAt;
  final String? createdByName;

  const FollowUpEvent({
    required this.id,
    required this.eventType,
    this.summary,
    this.channel,
    this.direction,
    this.outcome,
    this.withWhom,
    this.durationMinutes,
    this.sequence,
    this.occurredAt,
    this.createdByName,
  });

  factory FollowUpEvent.fromJson(Map<String, dynamic> j) {
    final p = j['payload'] is Map<String, dynamic> ? j['payload'] as Map<String, dynamic> : const <String, dynamic>{};
    return FollowUpEvent(
      id: j['id']?.toString() ?? '',
      eventType: j['event_type']?.toString() ?? '',
      summary: _str(j['summary']),
      channel: _str(p['channel']) ?? _str(p['kind']),
      direction: _str(p['direction']),
      outcome: _str(p['outcome']),
      withWhom: _str(p['with_whom']),
      durationMinutes: _numOrNull(p['duration_minutes'])?.toInt(),
      sequence: _numOrNull(p['sequence'])?.toInt(),
      occurredAt: _date(j['occurred_at']),
      createdByName: _str(j['created_by_name']),
    );
  }
}

class FollowUpPage {
  final List<FollowUpEvent> events;
  final String? nextCursor;

  const FollowUpPage({this.events = const [], this.nextCursor});

  factory FollowUpPage.fromJson(Map<String, dynamic> j) {
    final events = j['events'];
    return FollowUpPage(
      events: events is List ? events.whereType<Map<String, dynamic>>().map(FollowUpEvent.fromJson).toList() : const [],
      nextCursor: _str(j['nextCursor']),
    );
  }
}

/// "Telegram · 2 days ago" for a list; "Never contacted" when nobody has been in touch.
String lastContactText(DateTime? at, String? channel, {DateTime? now}) {
  if (at == null) return 'Never contacted';
  final days = (now ?? DateTime.now()).difference(at).inDays;
  final ago = days <= 0 ? 'today' : days == 1 ? 'yesterday' : '$days days ago';
  final how = channelLabel(channel);
  return how.isEmpty ? 'Contacted $ago' : '$how · $ago';
}

// ── Pages and filters ───────────────────────────────────────────────────────

class CrmPage<T> {
  final List<T> items;
  final int page;
  final int limit;
  final int total;
  final Map<String, int> counts;

  const CrmPage({this.items = const [], this.page = 1, this.limit = 40, this.total = 0, this.counts = const {}});

  factory CrmPage.fromJson(Map<String, dynamic> json, T Function(Map<String, dynamic>) item) {
    final data = json['data'];
    final meta = json['meta'] is Map<String, dynamic> ? json['meta'] as Map<String, dynamic> : const <String, dynamic>{};
    final counts = json['counts'] is Map<String, dynamic> ? json['counts'] as Map<String, dynamic> : const <String, dynamic>{};
    return CrmPage(
      items: data is List ? data.whereType<Map<String, dynamic>>().map(item).toList() : const [],
      page: _num(meta['page'] ?? 1).toInt(),
      limit: _num(meta['limit'] ?? 40).toInt(),
      total: _num(meta['total']).toInt(),
      counts: {for (final e in counts.entries) e.key: _num(e.value).toInt()},
    );
  }

  bool get hasMore => page * limit < total;

  CrmPage<T> append(CrmPage<T> next) =>
      CrmPage(items: [...items, ...next.items], page: next.page, limit: next.limit, total: next.total, counts: counts.isEmpty ? next.counts : counts);
}

/// The lead list filters; the key of the list provider, so equality matters.
class LeadQuery {
  final String q;

  /// 'open' (new, contacted, qualified), a status, or null for all.
  final String? status;
  final bool mine;

  const LeadQuery({this.q = '', this.status = 'open', this.mine = false});

  LeadQuery copyWith({String? q, String? status, bool clearStatus = false, bool? mine}) =>
      LeadQuery(q: q ?? this.q, status: clearStatus ? null : (status ?? this.status), mine: mine ?? this.mine);

  Map<String, dynamic> toParams(int page, int limit) => {
        if (q.trim().isNotEmpty) 'q': q.trim(),
        if (status != null) 'status': status,
        if (mine) 'owner_id': 'me',
        'page': page,
        'limit': limit,
      };

  @override
  bool operator ==(Object other) => other is LeadQuery && other.q == q && other.status == status && other.mine == mine;

  @override
  int get hashCode => Object.hash(q, status, mine);
}

// ── CRM ↔ Sales bridge (featureslist §28) ──────────────────────────────────

class LinkedOrder {
  final String orderId;
  final String orderCode;
  final String? customerName;
  final String state;
  final double total;
  final String currency;
  final DateTime? createdAt;

  const LinkedOrder({required this.orderId, required this.orderCode, this.customerName, required this.state, this.total = 0, this.currency = 'ETB', this.createdAt});

  factory LinkedOrder.fromJson(Map<String, dynamic> j) => LinkedOrder(
        orderId: j['order_id']?.toString() ?? '',
        orderCode: j['order_code']?.toString() ?? '',
        customerName: _str(j['customer_name']),
        state: j['state']?.toString() ?? 'draft',
        total: _num(j['total']),
        currency: _str(j['currency']) ?? 'ETB',
        createdAt: _date(j['created_at']),
      );
}

class LinkedOpportunity {
  final String opportunityId;
  final String opportunityCode;
  final String opportunityName;
  final String status;
  final double expectedRevenue;
  final String currency;

  const LinkedOpportunity({required this.opportunityId, required this.opportunityCode, required this.opportunityName, required this.status, this.expectedRevenue = 0, this.currency = 'ETB'});

  factory LinkedOpportunity.fromJson(Map<String, dynamic> j) => LinkedOpportunity(
        opportunityId: j['opportunity_id']?.toString() ?? '',
        opportunityCode: j['opportunity_code']?.toString() ?? '',
        opportunityName: j['opportunity_name']?.toString() ?? '',
        status: j['status']?.toString() ?? 'open',
        expectedRevenue: _num(j['expected_revenue']),
        currency: _str(j['currency']) ?? 'ETB',
      );
}

// ── Quotation tracking (CRM §1.7) ────────────────────────────────────────

class QuotationTracking {
  final String orderId;
  final String orderCode;
  final String state;
  final String? customerName;
  final double total;
  final String currency;
  final DateTime? createdAt;
  final DateTime? confirmedAt;
  final String? expiryDate;

  const QuotationTracking({required this.orderId, required this.orderCode, required this.state, this.customerName, this.total = 0, this.currency = 'ETB', this.createdAt, this.confirmedAt, this.expiryDate});

  factory QuotationTracking.fromJson(Map<String, dynamic> j) => QuotationTracking(
        orderId: j['order_id']?.toString() ?? '',
        orderCode: j['order_code']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        customerName: _str(j['customer_name']),
        total: _num(j['total']),
        currency: _str(j['currency']) ?? 'ETB',
        createdAt: _date(j['created_at']),
        confirmedAt: _date(j['confirmed_at']),
        expiryDate: _str(j['expiry_date']),
      );
}

// ── Purchase history (CRM §1.7) ──────────────────────────────────────────

class PurchaseHistoryOrder {
  final String orderId;
  final String orderCode;
  final String state;
  final double total;
  final String currency;
  final DateTime? createdAt;

  const PurchaseHistoryOrder({required this.orderId, required this.orderCode, required this.state, this.total = 0, this.currency = 'ETB', this.createdAt});

  factory PurchaseHistoryOrder.fromJson(Map<String, dynamic> j) => PurchaseHistoryOrder(
        orderId: j['id']?.toString() ?? '',
        orderCode: j['code']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        total: _num(j['total']),
        currency: _str(j['currency']) ?? 'ETB',
        createdAt: _date(j['order_date']),
      );
}

class PurchaseHistoryInvoice {
  final String invoiceId;
  final String invoiceCode;
  final String state;
  final double total;
  final String currency;
  final String? dueDate;
  final double? amountDue;

  const PurchaseHistoryInvoice({required this.invoiceId, required this.invoiceCode, required this.state, this.total = 0, this.currency = 'ETB', this.dueDate, this.amountDue});

  factory PurchaseHistoryInvoice.fromJson(Map<String, dynamic> j) => PurchaseHistoryInvoice(
        invoiceId: j['id']?.toString() ?? '',
        invoiceCode: j['number']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        total: _num(j['total']),
        currency: _str(j['currency']) ?? 'ETB',
        dueDate: _str(j['date']),
        amountDue: j['residual'] != null ? _num(j['residual']) : null,
      );
}

class PurchaseHistoryTotals {
  final int orderCount;
  final double totalRevenue;
  final String? lastOrderDate;

  const PurchaseHistoryTotals({this.orderCount = 0, this.totalRevenue = 0, this.lastOrderDate});

  factory PurchaseHistoryTotals.fromJson(Map<String, dynamic> j) => PurchaseHistoryTotals(
        orderCount: (j['order_count'] as num?)?.toInt() ?? 0,
        totalRevenue: _num(j['total_revenue']),
        lastOrderDate: _str(j['last_order_date']),
      );
}

class PurchaseHistoryData {
  final List<PurchaseHistoryOrder> orders;
  final List<PurchaseHistoryInvoice> invoices;
  final PurchaseHistoryTotals totals;

  const PurchaseHistoryData({this.orders = const [], this.invoices = const [], this.totals = const PurchaseHistoryTotals()});

  factory PurchaseHistoryData.fromJson(Map<String, dynamic> j) => PurchaseHistoryData(
        orders: (j['orders'] as List?)?.whereType<Map<String, dynamic>>().map(PurchaseHistoryOrder.fromJson).toList() ?? const [],
        invoices: (j['invoices'] as List?)?.whereType<Map<String, dynamic>>().map(PurchaseHistoryInvoice.fromJson).toList() ?? const [],
        totals: PurchaseHistoryTotals.fromJson(j['totals'] is Map<String, dynamic> ? j['totals'] : {}),
      );
}

// ── Report models (CRM §1.9–1.10) ───────────────────────────────────────

class TeamPerformanceEntry {
  final String? teamId;
  final String teamName;
  final int memberCount;
  final int dealsWon;
  final double wonRevenue;
  final int openDeals;
  final double pipelineValue;
  final int activitiesDone;

  const TeamPerformanceEntry({this.teamId, required this.teamName, this.memberCount = 0, this.dealsWon = 0, this.wonRevenue = 0, this.openDeals = 0, this.pipelineValue = 0, this.activitiesDone = 0});

  factory TeamPerformanceEntry.fromJson(Map<String, dynamic> j) => TeamPerformanceEntry(
        teamId: _str(j['id']),
        teamName: j['name']?.toString() ?? '—',
        memberCount: (j['member_count'] as num?)?.toInt() ?? 0,
        dealsWon: (j['deals_won'] as num?)?.toInt() ?? 0,
        wonRevenue: _num(j['won_revenue']),
        openDeals: (j['open_deals'] as num?)?.toInt() ?? 0,
        pipelineValue: _num(j['pipeline_value']),
        activitiesDone: (j['activities_done'] as num?)?.toInt() ?? 0,
      );
}

class TeamPerformanceData {
  final List<TeamPerformanceEntry> teams;

  const TeamPerformanceData({this.teams = const []});

  factory TeamPerformanceData.fromJson(Map<String, dynamic> j) => TeamPerformanceData(
        teams: (j['teams'] as List?)?.whereType<Map<String, dynamic>>().map(TeamPerformanceEntry.fromJson).toList() ?? const [],
      );
}

class ActivityTypeCount {
  final String type;
  final int total;
  final int completed;

  const ActivityTypeCount({required this.type, this.total = 0, this.completed = 0});

  factory ActivityTypeCount.fromJson(Map<String, dynamic> j) => ActivityTypeCount(
        type: j['type']?.toString() ?? '',
        total: (j['total'] as num?)?.toInt() ?? 0,
        completed: (j['completed'] as num?)?.toInt() ?? 0,
      );
}

class TopRepEntry {
  final String rep;
  final int totalActivities;
  final int completed;

  const TopRepEntry({required this.rep, this.totalActivities = 0, this.completed = 0});

  factory TopRepEntry.fromJson(Map<String, dynamic> j) => TopRepEntry(
        rep: j['rep']?.toString() ?? '—',
        totalActivities: (j['total_activities'] as num?)?.toInt() ?? 0,
        completed: (j['completed'] as num?)?.toInt() ?? 0,
      );
}

class CustomerActivityData {
  final List<ActivityTypeCount> byType;
  final int overdueCount;
  final List<TopRepEntry> topReps;

  const CustomerActivityData({this.byType = const [], this.overdueCount = 0, this.topReps = const []});

  factory CustomerActivityData.fromJson(Map<String, dynamic> j) => CustomerActivityData(
        byType: (j['by_type'] as List?)?.whereType<Map<String, dynamic>>().map(ActivityTypeCount.fromJson).toList() ?? const [],
        overdueCount: (j['overdue_count'] as num?)?.toInt() ?? 0,
        topReps: (j['top_reps'] as List?)?.whereType<Map<String, dynamic>>().map(TopRepEntry.fromJson).toList() ?? const [],
      );
}

// ── Enriched customers ────────────────────────────────────────────────────

class CrmCustomer {
  final String id;
  final String name;
  final String? contactType;
  final String? email;
  final String? phone;
  final String? tin;
  final String? accountManagerId;
  final String? accountManagerName;
  final String? categoryId;
  final String? categoryName;
  final String? region;
  final int openDeals;
  final double pipelineValue;
  final DateTime? lastActivityAt;
  final int activityCount;

  const CrmCustomer({
    required this.id, required this.name, this.contactType, this.email, this.phone, this.tin,
    this.accountManagerId, this.accountManagerName, this.categoryId, this.categoryName, this.region,
    this.openDeals = 0, this.pipelineValue = 0, this.lastActivityAt, this.activityCount = 0,
  });

  factory CrmCustomer.fromJson(Map<String, dynamic> j) => CrmCustomer(
        id: j['id']?.toString() ?? '',
        name: _str(j['name']) ?? '',
        contactType: _str(j['contact_type']),
        email: _str(j['email']),
        phone: _str(j['phone']),
        tin: _str(j['tin']),
        accountManagerId: _str(j['account_manager_id']),
        accountManagerName: _str(j['account_manager_name']),
        categoryId: _str(j['category_id']),
        categoryName: _str(j['category_name']),
        region: _str(j['region']),
        openDeals: _num(j['open_deals']).toInt(),
        pipelineValue: _num(j['pipeline_value']),
        lastActivityAt: _date(j['last_activity_at']),
        activityCount: _num(j['activity_count']).toInt(),
      );
}

class CrmCustomerDetail {
  final String id;
  final String name;
  final String? contactType;
  final String? email;
  final String? phone;
  final String? mobile;
  final String? tin;
  final String? vatNumber;
  final String? accountManagerName;
  final String? categoryName;
  final String? region;
  final String? industry;
  final String? street;
  final String? city;
  final String? country;
  final String? notes;
  final List<_CustomerDeal> deals;
  final List<RelatedCompany> related;
  final _CustomerStats stats;

  const CrmCustomerDetail({
    required this.id, required this.name, this.contactType, this.email, this.phone, this.mobile,
    this.tin, this.vatNumber, this.accountManagerName, this.categoryName, this.region, this.industry,
    this.street, this.city, this.country, this.notes,
    this.deals = const [], this.related = const [], this.stats = const _CustomerStats(),
  });

  factory CrmCustomerDetail.fromJson(Map<String, dynamic> j) => CrmCustomerDetail(
        id: j['id']?.toString() ?? '',
        name: _str(j['name']) ?? '',
        contactType: _str(j['contact_type']),
        email: _str(j['email']),
        phone: _str(j['phone']),
        mobile: _str(j['mobile']),
        tin: _str(j['tin']),
        vatNumber: _str(j['vat_number']),
        accountManagerName: _str(j['account_manager_name']),
        categoryName: _str(j['category_name']),
        region: _str(j['region']),
        industry: _str(j['industry']),
        street: _str(j['street']),
        city: _str(j['city']),
        country: _str(j['country']),
        notes: _str(j['notes']),
        deals: (j['deals'] as List?)?.whereType<Map<String, dynamic>>().map(_CustomerDeal.fromJson).toList() ?? const [],
        related: (j['related'] as List?)?.whereType<Map<String, dynamic>>().map(RelatedCompany.fromJson).toList() ?? const [],
        stats: _CustomerStats.fromJson(j['stats'] is Map<String, dynamic> ? j['stats'] : {}),
      );
}

class _CustomerDeal {
  final String id;
  final String? code;
  final String name;
  final String status;
  final double expectedRevenue;
  final String? currency;
  final String? stageName;
  final String? pipelineName;

  const _CustomerDeal({required this.id, this.code, required this.name, required this.status, this.expectedRevenue = 0, this.currency, this.stageName, this.pipelineName});

  factory _CustomerDeal.fromJson(Map<String, dynamic> j) => _CustomerDeal(
        id: j['id']?.toString() ?? '',
        code: _str(j['code']),
        name: _str(j['name']) ?? '',
        status: _str(j['status']) ?? 'open',
        expectedRevenue: _num(j['expected_revenue']),
        currency: _str(j['currency']),
        stageName: _str(j['stage_name']),
        pipelineName: _str(j['pipeline_name']),
      );
}

class RelatedCompany {
  final String id;
  final String? relationship;
  final String? notes;
  final String relatedId;
  final String relatedName;
  final String? relatedType;

  const RelatedCompany({required this.id, this.relationship, this.notes, required this.relatedId, required this.relatedName, this.relatedType});

  factory RelatedCompany.fromJson(Map<String, dynamic> j) => RelatedCompany(
        id: j['id']?.toString() ?? '',
        relationship: _str(j['relationship']),
        notes: _str(j['notes']),
        relatedId: j['related_id']?.toString() ?? '',
        relatedName: _str(j['related_name']) ?? '',
        relatedType: _str(j['related_type']),
      );
}

class _CustomerStats {
  final int openDeals;
  final int wonDeals;
  final double pipelineValue;
  final double wonRevenue;
  final DateTime? lastActivityAt;
  final int totalActivities;

  const _CustomerStats({this.openDeals = 0, this.wonDeals = 0, this.pipelineValue = 0, this.wonRevenue = 0, this.lastActivityAt, this.totalActivities = 0});

  factory _CustomerStats.fromJson(Map<String, dynamic> j) => _CustomerStats(
        openDeals: _num(j['open_deals']).toInt(),
        wonDeals: _num(j['won_deals']).toInt(),
        pipelineValue: _num(j['pipeline_value']),
        wonRevenue: _num(j['won_revenue']),
        lastActivityAt: _date(j['last_activity_at']),
        totalActivities: _num(j['total_activities']).toInt(),
      );
}

// ── Feedback ──────────────────────────────────────────────────────────────

class CrmFeedback {
  final String id;
  final String? contactId;
  final String? contactName;
  final String? complaintId;
  final String feedbackType;
  final int? score;
  final String? comment;
  final String? submittedByName;
  final String? submittedByEmail;
  final DateTime? createdAt;

  const CrmFeedback({
    required this.id, this.contactId, this.contactName, this.complaintId,
    required this.feedbackType, this.score, this.comment,
    this.submittedByName, this.submittedByEmail, this.createdAt,
  });

  factory CrmFeedback.fromJson(Map<String, dynamic> j) => CrmFeedback(
        id: j['id']?.toString() ?? '',
        contactId: _str(j['contact_id']),
        contactName: _str(j['contact_name']),
        complaintId: _str(j['complaint_id']),
        feedbackType: _str(j['feedback_type']) ?? 'general',
        score: j['score'] is num ? (j['score'] as num).toInt() : null,
        comment: _str(j['comment']),
        submittedByName: _str(j['submitted_by_name']),
        submittedByEmail: _str(j['submitted_by_email']),
        createdAt: _date(j['created_at']),
      );
}

class CrmFeedbackSummary {
  final List<_FeedbackTypeStats> byType;
  final int total;
  final double avgScore;
  final int? nps;

  const CrmFeedbackSummary({this.byType = const [], this.total = 0, this.avgScore = 0, this.nps});

  factory CrmFeedbackSummary.fromJson(Map<String, dynamic> j) {
    final overall = j['overall'] is Map<String, dynamic> ? j['overall'] as Map<String, dynamic> : const <String, dynamic>{};
    return CrmFeedbackSummary(
      byType: (j['byType'] as List?)?.whereType<Map<String, dynamic>>().map(_FeedbackTypeStats.fromJson).toList() ?? const [],
      total: _num(overall['total']).toInt(),
      avgScore: _num(overall['avg_score']),
      nps: overall['nps'] is num ? (overall['nps'] as num).toInt() : null,
    );
  }
}

class _FeedbackTypeStats {
  final String type;
  final int total;
  final double avgScore;
  final int promoters;
  final int detractors;

  const _FeedbackTypeStats({required this.type, this.total = 0, this.avgScore = 0, this.promoters = 0, this.detractors = 0});

  factory _FeedbackTypeStats.fromJson(Map<String, dynamic> j) => _FeedbackTypeStats(
        type: j['type']?.toString() ?? 'general',
        total: _num(j['total']).toInt(),
        avgScore: _num(j['avg_score']),
        promoters: _num(j['promoters']).toInt(),
        detractors: _num(j['detractors']).toInt(),
      );
}

const feedbackTypeLabel = <String, String>{
  'general': 'General',
  'nps': 'NPS',
  'csat': 'CSAT',
  'post_resolution': 'Post-resolution',
};

// ── Customer query ────────────────────────────────────────────────────────

class CustomerQuery {
  final String q;
  final String? categoryId;

  const CustomerQuery({this.q = '', this.categoryId});

  CustomerQuery copyWith({String? q, String? categoryId, bool clearCategory = false}) =>
      CustomerQuery(q: q ?? this.q, categoryId: clearCategory ? null : (categoryId ?? this.categoryId));

  Map<String, dynamic> toParams(int page, int limit) => {
        if (q.trim().isNotEmpty) 'search': q.trim(),
        if (categoryId != null) 'category_id': categoryId,
        'page': page,
        'limit': limit,
      };

  @override
  bool operator ==(Object other) => other is CustomerQuery && other.q == q && other.categoryId == categoryId;

  @override
  int get hashCode => Object.hash(q, categoryId);
}

// ── Reminder options ──────────────────────────────────────────────────────

const reminderOptions = <(int?, String)>[
  (null, 'No reminder'),
  (5, '5 minutes before'),
  (15, '15 minutes before'),
  (30, '30 minutes before'),
  (60, '1 hour before'),
  (1440, '1 day before'),
];

// ── Queries ────────────────────────────────────────────────────────────────

class DealQuery {
  final String q;

  /// 'open', 'won', 'lost', or null for all.
  final String? status;
  final bool mine;

  /// 'overdue', 'no_activity' or 'stuck'.
  final String? attention;

  const DealQuery({this.q = '', this.status = 'open', this.mine = false, this.attention});

  DealQuery copyWith({String? q, String? status, bool clearStatus = false, bool? mine, String? attention, bool clearAttention = false}) => DealQuery(
        q: q ?? this.q,
        status: clearStatus ? null : (status ?? this.status),
        mine: mine ?? this.mine,
        attention: clearAttention ? null : (attention ?? this.attention),
      );

  Map<String, dynamic> toParams(int page, int limit) => {
        if (q.trim().isNotEmpty) 'q': q.trim(),
        if (status != null) 'status': status,
        if (mine) 'owner_id': 'me',
        if (attention != null) 'attention': attention,
        'page': page,
        'limit': limit,
      };

  @override
  bool operator ==(Object other) =>
      other is DealQuery && other.q == q && other.status == status && other.mine == mine && other.attention == attention;

  @override
  int get hashCode => Object.hash(q, status, mine, attention);
}

class ActivityQuery {
  /// 'overdue', 'today', 'upcoming', 'open' or 'done'.
  final String when;

  /// 'me', 'all' or a person.
  final String assignedTo;
  final String? relatedType;
  final String? relatedId;

  const ActivityQuery({this.when = 'open', this.assignedTo = 'me', this.relatedType, this.relatedId});

  Map<String, dynamic> toParams(int page, int limit) => {
        'when': when,
        'assigned_to': assignedTo,
        if (relatedType != null) 'related_type': relatedType,
        if (relatedId != null) 'related_id': relatedId,
        'page': page,
        'limit': limit,
      };

  @override
  bool operator ==(Object other) =>
      other is ActivityQuery && other.when == when && other.assignedTo == assignedTo && other.relatedType == relatedType && other.relatedId == relatedId;

  @override
  int get hashCode => Object.hash(when, assignedTo, relatedType, relatedId);
}

// ── Complaints ─────────────────────────────────────────────────────────────

const complaintStatusLabel = <String, String>{
  'open': 'Open',
  'in_progress': 'In Progress',
  'resolved': 'Resolved',
  'closed': 'Closed',
  'reopened': 'Reopened',
};

const complaintPriorityLabel = <String, String>{
  'low': 'Low',
  'medium': 'Medium',
  'high': 'High',
  'urgent': 'Urgent',
};

class CrmComplaint {
  final String id;
  final String code;
  final String subject;
  final String? description;
  final String status;
  final String priority;
  final String? contactId;
  final String? contactName;
  final String? assignedTo;
  final String? assignedToName;
  final String? teamId;
  final String? teamName;
  final String? reportedByName;
  final String? reportedByEmail;
  final String? reportedByPhone;
  final List<String> tags;
  final String? dueDate;
  final String? resolvedAt;
  final String? closedAt;
  final String? resolutionNotes;
  final int? satisfactionRating;
  final String? satisfactionComment;
  final bool isActive;
  final DateTime? createdAt;

  const CrmComplaint({
    required this.id, required this.code, required this.subject, this.description,
    required this.status, required this.priority, this.contactId, this.contactName,
    this.assignedTo, this.assignedToName, this.teamId, this.teamName,
    this.reportedByName, this.reportedByEmail, this.reportedByPhone,
    this.tags = const [], this.dueDate, this.resolvedAt, this.closedAt,
    this.resolutionNotes, this.satisfactionRating, this.satisfactionComment,
    this.isActive = true, this.createdAt,
  });

  factory CrmComplaint.fromJson(Map<String, dynamic> j) => CrmComplaint(
        id: j['id']?.toString() ?? '',
        code: _str(j['code']) ?? '',
        subject: _str(j['subject']) ?? '',
        description: _str(j['description']),
        status: _str(j['status']) ?? 'open',
        priority: _str(j['priority']) ?? 'medium',
        contactId: _str(j['contact_id']),
        contactName: _str(j['contact_name']),
        assignedTo: _str(j['assigned_to']),
        assignedToName: _str(j['assigned_to_name']),
        teamId: _str(j['team_id']),
        teamName: _str(j['team_name']),
        reportedByName: _str(j['reported_by_name']),
        reportedByEmail: _str(j['reported_by_email']),
        reportedByPhone: _str(j['reported_by_phone']),
        tags: _strings(j['tags']),
        dueDate: _day(j['due_date']),
        resolvedAt: _str(j['resolved_at']),
        closedAt: _str(j['closed_at']),
        resolutionNotes: _str(j['resolution_notes']),
        satisfactionRating: j['satisfaction_rating'] is num ? (j['satisfaction_rating'] as num).toInt() : null,
        satisfactionComment: _str(j['satisfaction_comment']),
        isActive: j['is_active'] != false,
        createdAt: _date(j['created_at']),
      );
}

class CrmComplaintSummary {
  final int open;
  final int inProgress;
  final int resolved;
  final int closed;
  final int reopened;
  final double avgResolutionHours;
  final double avgSatisfaction;

  const CrmComplaintSummary({
    this.open = 0, this.inProgress = 0, this.resolved = 0, this.closed = 0,
    this.reopened = 0, this.avgResolutionHours = 0, this.avgSatisfaction = 0,
  });

  factory CrmComplaintSummary.fromJson(Map<String, dynamic> j) => CrmComplaintSummary(
        open: (j['open'] as num?)?.toInt() ?? 0,
        inProgress: (j['in_progress'] as num?)?.toInt() ?? 0,
        resolved: (j['resolved'] as num?)?.toInt() ?? 0,
        closed: (j['closed'] as num?)?.toInt() ?? 0,
        reopened: (j['reopened'] as num?)?.toInt() ?? 0,
        avgResolutionHours: _num(j['avg_resolution_hours']),
        avgSatisfaction: _num(j['avg_satisfaction']),
      );
}

// ── Teams ──────────────────────────────────────────────────────────────────

class CrmTeam {
  final String id;
  final String name;
  final String? leaderId;
  final String? leaderName;
  final int memberCount;
  final bool isActive;

  const CrmTeam({
    required this.id, required this.name, this.leaderId, this.leaderName,
    this.memberCount = 0, this.isActive = true,
  });

  factory CrmTeam.fromJson(Map<String, dynamic> j) => CrmTeam(
        id: j['id']?.toString() ?? '',
        name: _str(j['name']) ?? '',
        leaderId: _str(j['leader_id']),
        leaderName: _str(j['leader_name']),
        memberCount: (j['member_count'] as num?)?.toInt() ?? 0,
        isActive: j['is_active'] != false,
      );
}

// ── Dashboard ──────────────────────────────────────────────────────────────

class CrmDashboardData {
  final _CrmLeadStats leads;
  final _CrmDealStats deals;

  const CrmDashboardData({required this.leads, required this.deals});

  factory CrmDashboardData.fromJson(Map<String, dynamic> j) => CrmDashboardData(
        leads: _CrmLeadStats.fromJson(j['leads'] is Map<String, dynamic> ? j['leads'] as Map<String, dynamic> : const {}),
        deals: _CrmDealStats.fromJson(j['deals'] is Map<String, dynamic> ? j['deals'] as Map<String, dynamic> : const {}),
      );
}

class _CrmLeadStats {
  final int totalLeads;
  final int openLeads;
  final int leadsThisMonth;
  final int convertedLeads;
  final int conversionRate;

  const _CrmLeadStats({this.totalLeads = 0, this.openLeads = 0, this.leadsThisMonth = 0, this.convertedLeads = 0, this.conversionRate = 0});

  factory _CrmLeadStats.fromJson(Map<String, dynamic> j) => _CrmLeadStats(
        totalLeads: (j['total_leads'] as num?)?.toInt() ?? 0,
        openLeads: (j['open_leads'] as num?)?.toInt() ?? 0,
        leadsThisMonth: (j['leads_this_month'] as num?)?.toInt() ?? 0,
        convertedLeads: (j['converted_leads'] as num?)?.toInt() ?? 0,
        conversionRate: (j['conversion_rate'] as num?)?.toInt() ?? 0,
      );
}

class _CrmDealStats {
  final int openDeals;
  final int wonDeals;
  final int lostDeals;
  final int wonThisMonth;
  final double pipelineValue;
  final double wonRevenueThisMonth;
  final double avgCycleDays;
  final int winRate;

  const _CrmDealStats({
    this.openDeals = 0, this.wonDeals = 0, this.lostDeals = 0, this.wonThisMonth = 0,
    this.pipelineValue = 0, this.wonRevenueThisMonth = 0, this.avgCycleDays = 0, this.winRate = 0,
  });

  factory _CrmDealStats.fromJson(Map<String, dynamic> j) => _CrmDealStats(
        openDeals: (j['open_deals'] as num?)?.toInt() ?? 0,
        wonDeals: (j['won_deals'] as num?)?.toInt() ?? 0,
        lostDeals: (j['lost_deals'] as num?)?.toInt() ?? 0,
        wonThisMonth: (j['won_this_month'] as num?)?.toInt() ?? 0,
        pipelineValue: _num(j['pipeline_value']),
        wonRevenueThisMonth: _num(j['won_revenue_this_month']),
        avgCycleDays: _num(j['avg_cycle_days']),
        winRate: (j['win_rate'] as num?)?.toInt() ?? 0,
      );
}

// ── Duplicate Detection (CRM 6) ──────────────────────────────────────────────

class DuplicateMatch {
  final String id;
  final String code;
  final String name;
  final String? tin;
  final String? phone;
  final String? mobile;
  final String? email;
  final String contactType;
  final String reason;
  final int confidence;

  const DuplicateMatch({
    required this.id, required this.code, required this.name, this.tin,
    this.phone, this.mobile, this.email, required this.contactType,
    required this.reason, required this.confidence,
  });

  factory DuplicateMatch.fromJson(Map<String, dynamic> j) => DuplicateMatch(
    id: j['id']?.toString() ?? '',
    code: j['code']?.toString() ?? '',
    name: j['name']?.toString() ?? '',
    tin: _str(j['tin']),
    phone: _str(j['phone']),
    mobile: _str(j['mobile']),
    email: _str(j['email']),
    contactType: j['contact_type']?.toString() ?? 'company',
    reason: j['reason']?.toString() ?? '',
    confidence: (_numOrNull(j['confidence']) ?? 0).toInt(),
  );
}

// ── Company Hierarchy (CRM 6) ─────────────────────────────────────────────────

class HierarchyNode {
  final String id;
  final String code;
  final String name;
  final String contactType;
  final String? parentId;
  final int depth;
  final int childrenCount;
  final List<HierarchyNode> children;

  const HierarchyNode({
    required this.id, required this.code, required this.name,
    required this.contactType, this.parentId, this.depth = 0,
    this.childrenCount = 0, this.children = const [],
  });

  factory HierarchyNode.fromJson(Map<String, dynamic> j) => HierarchyNode(
    id: j['id']?.toString() ?? '',
    code: j['code']?.toString() ?? '',
    name: j['name']?.toString() ?? '',
    contactType: j['contact_type']?.toString() ?? 'company',
    parentId: _str(j['parent_id']),
    depth: (_numOrNull(j['depth']) ?? 0).toInt(),
    childrenCount: (_numOrNull(j['children_count']) ?? 0).toInt(),
    children: (j['children'] as List?)?.whereType<Map<String, dynamic>>().map(HierarchyNode.fromJson).toList() ?? const [],
  );
}

// ── Health Score (CRM 6) ──────────────────────────────────────────────────────

class HealthFactor {
  final String name;
  final int score;
  final int weight;
  final String explanation;

  const HealthFactor({required this.name, required this.score, required this.weight, required this.explanation});

  factory HealthFactor.fromJson(Map<String, dynamic> j) => HealthFactor(
    name: j['name']?.toString() ?? '',
    score: (_numOrNull(j['score']) ?? 0).toInt(),
    weight: (_numOrNull(j['weight']) ?? 0).toInt(),
    explanation: j['explanation']?.toString() ?? '',
  );
}

class HealthScore {
  final String id;
  final String contactId;
  final String? contactName;
  final String? contactCode;
  final int overallScore;
  final String riskLevel;
  final List<HealthFactor> factors;
  final int? previousScore;
  final String? scoreTrend;
  final DateTime? calculatedAt;

  const HealthScore({
    required this.id, required this.contactId, this.contactName, this.contactCode,
    required this.overallScore, required this.riskLevel, this.factors = const [],
    this.previousScore, this.scoreTrend, this.calculatedAt,
  });

  factory HealthScore.fromJson(Map<String, dynamic> j) => HealthScore(
    id: j['id']?.toString() ?? '',
    contactId: j['contact_id']?.toString() ?? '',
    contactName: _str(j['contact_name']),
    contactCode: _str(j['contact_code']),
    overallScore: (_numOrNull(j['overall_score']) ?? 0).toInt(),
    riskLevel: j['risk_level']?.toString() ?? 'low',
    factors: (j['factors'] as List?)?.whereType<Map<String, dynamic>>().map(HealthFactor.fromJson).toList() ?? const [],
    previousScore: _numOrNull(j['previous_score'])?.toInt(),
    scoreTrend: _str(j['score_trend']),
    calculatedAt: _date(j['calculated_at']),
  );
}

/// Text for a required field: empty when missing.
String _text(dynamic v) => _str(v) ?? '';

// ── Revenue Forecast Matrix (CRM 7) ─────────────────────────────────────
class ForecastBucket {
  final int totalDeals;
  final double totalRevenue;
  const ForecastBucket({required this.totalDeals, required this.totalRevenue});
  factory ForecastBucket.fromJson(Map<String, dynamic> j) => ForecastBucket(
    totalDeals: (j['total_deals'] as num?)?.toInt() ?? 0,
    totalRevenue: (j['total_revenue'] as num?)?.toDouble() ?? 0,
  );
}

class RevenueForecastData {
  final ForecastBucket pipeline;
  final ForecastBucket bestCase;
  final ForecastBucket committed;
  final ForecastBucket closed;
  final int historicalAccuracy;
  const RevenueForecastData({required this.pipeline, required this.bestCase, required this.committed, required this.closed, required this.historicalAccuracy});
  factory RevenueForecastData.fromJson(Map<String, dynamic> j) => RevenueForecastData(
    pipeline: ForecastBucket.fromJson((j['pipeline'] as Map<String, dynamic>?) ?? {}),
    bestCase: ForecastBucket.fromJson((j['best_case'] as Map<String, dynamic>?) ?? {}),
    committed: ForecastBucket.fromJson((j['committed'] as Map<String, dynamic>?) ?? {}),
    closed: ForecastBucket.fromJson((j['closed'] as Map<String, dynamic>?) ?? {}),
    historicalAccuracy: (j['historical_accuracy'] as num?)?.toInt() ?? 0,
  );
}

// ── Rotting Deals (CRM 7) ───────────────────────────────────────────────
class RottingDeal {
  final String id;
  final String code;
  final String name;
  final String stageName;
  final String? ownerName;
  final double expectedRevenue;
  final String currency;
  final int daysInStage;
  final DateTime? lastActivityAt;
  const RottingDeal({required this.id, required this.code, required this.name, required this.stageName, this.ownerName, required this.expectedRevenue, required this.currency, required this.daysInStage, this.lastActivityAt});
  factory RottingDeal.fromJson(Map<String, dynamic> j) => RottingDeal(
    id: _text(j['id']),
    code: _text(j['code']),
    name: _text(j['name']),
    stageName: _text(j['stage_name']),
    ownerName: j['owner_name'] as String?,
    expectedRevenue: (j['expected_revenue'] as num?)?.toDouble() ?? 0,
    currency: _text(j['currency']),
    daysInStage: (j['days_in_stage'] as num?)?.toInt() ?? 0,
    lastActivityAt: j['last_activity_at'] != null ? DateTime.tryParse(j['last_activity_at'].toString()) : null,
  );
}

// ── Cohort Report (CRM 7) ───────────────────────────────────────────────
class CohortRow {
  final String cohort;
  final int cohortSize;
  final String? orderPeriod;
  final int activeCustomers;
  final double periodRevenue;
  const CohortRow({required this.cohort, required this.cohortSize, this.orderPeriod, required this.activeCustomers, required this.periodRevenue});
  factory CohortRow.fromJson(Map<String, dynamic> j) => CohortRow(
    cohort: _text(j['cohort']),
    cohortSize: (j['cohort_size'] as num?)?.toInt() ?? 0,
    orderPeriod: j['order_period'] as String?,
    activeCustomers: (j['active_customers'] as num?)?.toInt() ?? 0,
    periodRevenue: (j['period_revenue'] as num?)?.toDouble() ?? 0,
  );
}

class CohortData {
  final String granularity;
  final List<CohortRow> cohorts;
  const CohortData({required this.granularity, required this.cohorts});
  factory CohortData.fromJson(Map<String, dynamic> j) => CohortData(
    granularity: _text(j['granularity']),
    cohorts: (j['cohorts'] is List ? (j['cohorts'] as List).whereType<Map<String, dynamic>>() : const <Map<String, dynamic>>[]).map(CohortRow.fromJson).toList(),
  );
}
