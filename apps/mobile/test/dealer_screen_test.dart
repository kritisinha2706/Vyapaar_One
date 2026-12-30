import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vyapaar_mobile/screens/dealer_screen.dart';
import 'package:vyapaar_mobile/theme.dart';

const List<DealerCatalogueItem> _sampleCatalogue = [
  DealerCatalogueItem(
    brand: 'Shyam Steel',
    grade: 'Fe550D',
    diameterMm: 10,
    sku: 'SHY-550D-10',
    unit: 'MT',
    rate: '60000.00',
  ),
  DealerCatalogueItem(
    brand: 'Shyam Steel',
    grade: 'Fe550D',
    diameterMm: 12,
    sku: 'SHY-550D-12',
    unit: 'MT',
    rate: '58000.00',
  ),
  DealerCatalogueItem(
    brand: 'Tata Tiscon',
    grade: 'Fe550D',
    diameterMm: 16,
    sku: 'TAT-550D-16',
    unit: 'MT',
    rate: '65000.00',
  ),
];

Future<void> _pumpDealerScreen(
  WidgetTester tester, {
  List<DealerCatalogueItem> catalogue = _sampleCatalogue,
  List<CartLine> initialCart = const [],
  String knownCharges = '0.00',
  List<String> unresolvedCharges = const [],
  List<RepriceChange> repriceChanges = const [],
  Future<String> Function(List<CartLine> lines)? onSubmit,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      home: DealerCheckoutScreen(
        catalogue: catalogue,
        initialCart: initialCart,
        shipToAddress: 'Plot 14, Industrial Estate, Cuttack',
        requestedDate: '24 Dec 2026',
        freightPayer: 'To-pay (dealer)',
        knownCharges: knownCharges,
        unresolvedCharges: unresolvedCharges,
        repriceChanges: repriceChanges,
        onSubmit: onSubmit,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
      'groups catalogue by brand and grade and stepper updates material amount',
      (tester) async {
    await _pumpDealerScreen(tester);

    // Brand + grade group headers appear once each.
    expect(find.text('Shyam Steel · Fe550D'), findsOneWidget);
    expect(find.text('Tata Tiscon · Fe550D'), findsOneWidget);
    expect(find.text('10 mm'), findsOneWidget);
    expect(find.text('12 mm'), findsOneWidget);
    expect(find.text('16 mm'), findsOneWidget);

    // Increment 10 mm twice (2 * 60,000.00 = ₹1,20,000.00).
    final incBtn = find.byKey(const Key('dealer-inc-SHY-550D-10'));
    await tester.tap(incBtn);
    await tester.tap(incBtn);
    await tester.pumpAndSettle();

    final materialFinder = find.byKey(const Key('dealer-material-amount'));
    await tester.scrollUntilVisible(
      materialFinder,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();

    expect(tester.widget<Text>(materialFinder).data, '₹1,20,000.00');
  });

  testWidgets(
      'reprice warning shows old vs new rate/amount and gates submit until confirmed',
      (tester) async {
    await _pumpDealerScreen(
      tester,
      initialCart: [
        CartLine(item: _sampleCatalogue[0], quantity: 2),
      ],
      repriceChanges: const [
        RepriceChange(
          sku: 'SHY-550D-10',
          oldRate: '60000.00',
          newRate: '62000.00',
          oldAmount: '120000.00',
          newAmount: '124000.00',
        ),
      ],
    );

    expect(find.byKey(const Key('dealer-reprice-banner')), findsOneWidget);
    expect(find.textContaining('₹60,000.00'), findsWidgets);
    expect(find.textContaining('₹62,000.00'), findsOneWidget);
    expect(find.textContaining('₹1,20,000.00'), findsWidgets);
    expect(find.textContaining('₹1,24,000.00'), findsOneWidget);

    final submitFinder = find.byKey(const Key('dealer-submit-button'));
    await tester.scrollUntilVisible(
      submitFinder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();

    // Disabled before confirmation.
    expect(tester.widget<FilledButton>(submitFinder).onPressed, isNull);

    // Scroll back up to check confirmation box.
    final checkboxFinder =
        find.byKey(const Key('dealer-reprice-confirm-checkbox'));
    await tester.scrollUntilVisible(
      checkboxFinder,
      -300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(checkboxFinder);
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(
      submitFinder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();

    // Enabled after explicit confirmation.
    expect(tester.widget<FilledButton>(submitFinder).onPressed, isNotNull);
  });

  testWidgets('submit receipt displays order reference and Awaiting approval',
      (tester) async {
    await _pumpDealerScreen(
      tester,
      initialCart: [
        CartLine(item: _sampleCatalogue[0], quantity: 1),
      ],
      onSubmit: (_) async => 'ORD-2026-0042',
    );

    final submitFinder = find.byKey(const Key('dealer-submit-button'));
    await tester.scrollUntilVisible(
      submitFinder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(submitFinder);
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('dealer-receipt-card')), findsOneWidget);
    expect(find.textContaining('ORD-2026-0042'), findsOneWidget);
    expect(find.text('Awaiting approval'), findsOneWidget);
  });

  testWidgets('displays unresolved charges separately from material amount',
      (tester) async {
    await _pumpDealerScreen(
      tester,
      initialCart: [
        CartLine(item: _sampleCatalogue[0], quantity: 1),
      ],
      knownCharges: '1500.00',
      unresolvedCharges: const [
        'Freight (pending transporter quote)',
        'GST (finalized on invoice)',
      ],
    );

    final unresolvedFinder = find.byKey(const Key('dealer-unresolved-charges'));
    await tester.scrollUntilVisible(
      unresolvedFinder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();

    expect(
      tester.widget<Text>(find.byKey(const Key('dealer-material-amount'))).data,
      '₹60,000.00',
    );
    expect(
      tester.widget<Text>(find.byKey(const Key('dealer-known-charges'))).data,
      '₹1,500.00',
    );
    expect(find.text('Unresolved charges'), findsOneWidget);
    expect(
      find.text('• Freight (pending transporter quote)'),
      findsOneWidget,
    );
    expect(
      find.text('• GST (finalized on invoice)'),
      findsOneWidget,
    );
  });

  testWidgets('shows empty state when catalogue is empty', (tester) async {
    await _pumpDealerScreen(tester, catalogue: const []);
    expect(
      find.text('No products available in catalogue yet.'),
      findsOneWidget,
    );
    expect(find.byKey(const Key('dealer-submit-button')), findsNothing);
  });

  testWidgets('passes edited ship-to address and requested date on submit',
      (tester) async {
    String? sentAddress;
    String? sentDate;
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: DealerCheckoutScreen(
          catalogue: _sampleCatalogue,
          initialCart: [CartLine(item: _sampleCatalogue[0], quantity: 1)],
          onSubmitWithDetails: (
            lines, {
            required shipToAddress,
            required requestedDate,
          }) async {
            sentAddress = shipToAddress;
            sentDate = requestedDate;
            return 'ORD-2026-0099';
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    final shipToFinder = find.byKey(const Key('dealer-ship-to-field'));
    await tester.scrollUntilVisible(
      shipToFinder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(shipToFinder, 'Plot 9, Bhubaneswar');
    await tester.enterText(
      find.byKey(const Key('dealer-requested-date-field')),
      '2027-01-05',
    );
    final submitFinder = find.byKey(const Key('dealer-submit-button'));
    await tester.scrollUntilVisible(
      submitFinder,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(submitFinder);
    await tester.pumpAndSettle();

    expect(sentAddress, 'Plot 9, Bhubaneswar');
    expect(sentDate, '2027-01-05');
    expect(find.text('Plot 9, Bhubaneswar'), findsOneWidget);
    expect(find.text('2027-01-05'), findsOneWidget);
  });
}
