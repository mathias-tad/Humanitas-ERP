/// Models for sales enhancements: carriers, tax rules, phone orders, exchange rates, portal tokens.
library;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

class CarrierRow {
  final String id;
  final String name;
  final String code;
  final String carrierType;
  final String? trackingUrlTemplate;
  final bool isDefault;
  final bool active;

  const CarrierRow({
    required this.id,
    required this.name,
    required this.code,
    required this.carrierType,
    this.trackingUrlTemplate,
    this.isDefault = false,
    this.active = true,
  });

  factory CarrierRow.fromJson(Map<String, dynamic> j) => CarrierRow(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        code: j['code']?.toString() ?? '',
        carrierType: j['carrier_type']?.toString() ?? 'manual',
        trackingUrlTemplate: _s(j['tracking_url_template']),
        isDefault: j['is_default'] == true,
        active: j['active'] != false,
      );
}

class TaxRuleRow {
  final String id;
  final String name;
  final String code;
  final String taxType;
  final double rate;
  final String? region;
  final String? countryCode;
  final String appliesTo;
  final bool isCompound;
  final bool isGroup;
  final int sequence;
  final bool active;

  const TaxRuleRow({
    required this.id,
    required this.name,
    required this.code,
    required this.taxType,
    this.rate = 0,
    this.region,
    this.countryCode,
    this.appliesTo = 'sale',
    this.isCompound = false,
    this.isGroup = false,
    this.sequence = 10,
    this.active = true,
  });

  factory TaxRuleRow.fromJson(Map<String, dynamic> j) => TaxRuleRow(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        code: j['code']?.toString() ?? '',
        taxType: j['tax_type']?.toString() ?? 'vat',
        rate: _d(j['rate']),
        region: _s(j['region']),
        countryCode: _s(j['country_code']),
        appliesTo: j['applies_to']?.toString() ?? 'sale',
        isCompound: j['is_compound'] == true,
        isGroup: j['is_group'] == true,
        sequence: (j['sequence'] as num?)?.toInt() ?? 10,
        active: j['active'] != false,
      );
}

class PhoneOrderRow {
  final String id;
  final String? notes;
  final String? transcript;
  final String state;
  final String? orderId;
  final String? orderName;
  final bool aiDraft;
  final String? createdByName;
  final DateTime? createdAt;

  const PhoneOrderRow({
    required this.id,
    this.notes,
    this.transcript,
    required this.state,
    this.orderId,
    this.orderName,
    this.aiDraft = false,
    this.createdByName,
    this.createdAt,
  });

  factory PhoneOrderRow.fromJson(Map<String, dynamic> j) => PhoneOrderRow(
        id: j['id'].toString(),
        notes: _s(j['notes']),
        transcript: _s(j['transcript']),
        state: j['state']?.toString() ?? 'draft',
        orderId: _s(j['order_id']),
        orderName: _s(j['order_name']),
        aiDraft: j['ai_draft'] == true,
        createdByName: _s(j['created_by_name']),
        createdAt: DateTime.tryParse(j['created_at']?.toString() ?? ''),
      );
}

class ExchangeRateRow {
  final String id;
  final String fromCurrency;
  final String toCurrency;
  final double rate;
  final String rateDate;
  final String? source;

  const ExchangeRateRow({
    required this.id,
    required this.fromCurrency,
    required this.toCurrency,
    required this.rate,
    required this.rateDate,
    this.source,
  });

  factory ExchangeRateRow.fromJson(Map<String, dynamic> j) => ExchangeRateRow(
        id: j['id'].toString(),
        fromCurrency: j['from_currency']?.toString() ?? '',
        toCurrency: j['to_currency']?.toString() ?? '',
        rate: _d(j['rate']),
        rateDate: j['rate_date']?.toString() ?? '',
        source: _s(j['source']),
      );
}

class PortalToken {
  final String id;
  final String token;
  final String expiresAt;
  final String? usedAt;
  final String? signerName;
  final String createdAt;
  final String? portalUrl;

  const PortalToken({
    required this.id,
    required this.token,
    required this.expiresAt,
    this.usedAt,
    this.signerName,
    required this.createdAt,
    this.portalUrl,
  });

  factory PortalToken.fromJson(Map<String, dynamic> j) => PortalToken(
        id: j['id'].toString(),
        token: j['token']?.toString() ?? '',
        expiresAt: j['expires_at']?.toString() ?? '',
        usedAt: _s(j['used_at']),
        signerName: _s(j['signer_name']),
        createdAt: j['created_at']?.toString() ?? '',
        portalUrl: _s(j['portal_url']),
      );
}
