/// The company block at the top of every printed document (featureslist §41): invoices, receipts,
/// quotations, sales orders, delivery slips, picking lists and packing slips. Platform code, so any
/// module can print it without importing another module (AGENTS.md rule 30).
library;

String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

class PrintSeller {
  final String legalName;
  final String? tradeName;
  final String? tin;
  final String? subTin;
  final String? vatNumber;
  final String? vatRegisteredOn;
  final String? city;
  final String? zone;
  final String? subcity;
  final String? wereda;
  final String? kebele;
  final String? houseNumber;
  final String? phone;
  final String? email;
  final String? systemNumber;
  final bool einvoicing;

  const PrintSeller({
    this.legalName = '',
    this.tradeName,
    this.tin,
    this.subTin,
    this.vatNumber,
    this.vatRegisteredOn,
    this.city,
    this.zone,
    this.subcity,
    this.wereda,
    this.kebele,
    this.houseNumber,
    this.phone,
    this.email,
    this.systemNumber,
    this.einvoicing = false,
  });

  factory PrintSeller.fromJson(Map<String, dynamic> j) => PrintSeller(
        legalName: j['legal_name']?.toString() ?? '',
        tradeName: _s(j['trade_name']),
        tin: _s(j['tin']),
        subTin: _s(j['sub_tin']),
        vatNumber: _s(j['vat_number']),
        vatRegisteredOn: _s(j['vat_registered_on']),
        city: _s(j['city']),
        zone: _s(j['zone']),
        subcity: _s(j['subcity']),
        wereda: _s(j['wereda']),
        kebele: _s(j['kebele']),
        houseNumber: _s(j['house_number']),
        phone: _s(j['phone']),
        email: _s(j['email']),
        systemNumber: _s(j['system_number']),
        einvoicing: j['einvoicing'] == true,
      );
}
