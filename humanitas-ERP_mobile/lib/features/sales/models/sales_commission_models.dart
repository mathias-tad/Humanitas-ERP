double _toDouble(dynamic v) => v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0;

int _toInt(dynamic v) => v is int ? v : int.tryParse(v?.toString() ?? '') ?? 0;

class CommissionLeaderboardEntry {
  final String userId;
  final String userName;
  final double revenue;
  final double margin;
  final double quotaAmount;
  final double quotaAttainmentPercent;
  final double commissionEarned;
  final String payoutStatus;
  final int rank;

  const CommissionLeaderboardEntry({
    required this.userId,
    required this.userName,
    required this.revenue,
    required this.margin,
    required this.quotaAmount,
    required this.quotaAttainmentPercent,
    required this.commissionEarned,
    required this.payoutStatus,
    required this.rank,
  });

  factory CommissionLeaderboardEntry.fromJson(Map<String, dynamic> j) => CommissionLeaderboardEntry(
        userId: j['user_id']?.toString() ?? '',
        userName: j['user_name']?.toString() ?? 'Salesperson',
        revenue: _toDouble(j['revenue']),
        margin: _toDouble(j['margin']),
        quotaAmount: _toDouble(j['quota_amount']),
        quotaAttainmentPercent: _toDouble(j['quota_attainment_percent']),
        commissionEarned: _toDouble(j['commission_earned']),
        payoutStatus: j['payout_status']?.toString() ?? 'to_pay',
        rank: _toInt(j['rank']),
      );
}

class CommissionLeaderboardResponse {
  final String periodKey;
  final String periodType;
  final bool seesAll;
  final List<CommissionLeaderboardEntry> entries;

  const CommissionLeaderboardResponse({
    required this.periodKey,
    required this.periodType,
    required this.seesAll,
    required this.entries,
  });

  factory CommissionLeaderboardResponse.fromJson(Map<String, dynamic> j) => CommissionLeaderboardResponse(
        periodKey: j['period_key']?.toString() ?? '',
        periodType: j['period_type']?.toString() ?? 'monthly',
        seesAll: j['sees_all'] == true,
        entries: (j['entries'] as List<dynamic>? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(CommissionLeaderboardEntry.fromJson)
            .toList(),
      );
}
