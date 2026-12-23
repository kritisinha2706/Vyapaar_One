import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vyapaar_mobile/screens/yard_screen.dart';
import 'package:vyapaar_mobile/theme.dart';

Future<void> _pumpYardScreen(
  WidgetTester tester, {
  YardDraft? initialDraft,
  int orderedKg = 5000,
  bool holdNoticePresent = false,
  ValueChanged<YardDraft>? onSaveDraft,
  Future<void> Function(YardDraft)? onSubmit,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      home: YardScreen(
        initialDraft: initialDraft,
        orderedKg: orderedKg,
        holdNoticePresent: holdNoticePresent,
        onSaveDraft: onSaveDraft,
        onSubmit: onSubmit,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
      'computes net weight preview and warns on unallocated discrepancy (T19)',
      (tester) async {
    await _pumpYardScreen(tester, orderedKg: 5000);

    await tester.enterText(
      find.byKey(const Key('yard-vehicle-input')),
      'MH-12-AB-1234',
    );
    await tester.enterText(find.byKey(const Key('yard-gross-input')), '12850');
    await tester.enterText(find.byKey(const Key('yard-tare-input')), '8500');
    await tester.enterText(
      find.byKey(const Key('yard-allocated-input')),
      '4300',
    );
    await tester.pumpAndSettle();

    expect(find.text('4350 kg'), findsOneWidget);
    expect(find.textContaining('50 kg unallocated'), findsOneWidget);
    expect(
      find.text('5000 kg ordered · 4300 kg this trip · 700 kg remaining'),
      findsOneWidget,
    );
  });

  testWidgets('rejects gross <= tare without auto-swapping values',
      (tester) async {
    await _pumpYardScreen(tester);

    await tester.enterText(
      find.byKey(const Key('yard-vehicle-input')),
      'OD-02-XY-9999',
    );
    await tester.enterText(find.byKey(const Key('yard-gross-input')), '8000');
    await tester.enterText(find.byKey(const Key('yard-tare-input')), '8500');
    await tester.enterText(
      find.byKey(const Key('yard-allocated-input')),
      '300',
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('yard-gross-tare-error')),
      findsOneWidget,
    );
    // Ensure gross and tare fields were NOT auto-swapped.
    expect(
      tester.widget<TextField>(find.byKey(const Key('yard-gross-input'))).controller?.text,
      '8000',
    );
    expect(
      tester.widget<TextField>(find.byKey(const Key('yard-tare-input'))).controller?.text,
      '8500',
    );
    // Confirm button remains disabled.
    final confirmBtn = find.byKey(const Key('yard-confirm-button'));
    await tester.scrollUntilVisible(
      confirmBtn,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    final button = tester.widget<FilledButton>(confirmBtn);
    expect(button.onPressed, isNull);
  });

  testWidgets('bilingual confirm button is visible and disabled until valid',
      (tester) async {
    await _pumpYardScreen(tester, orderedKg: 500);

    expect(
      find.text('Confirm dispatch / प्रेषण की पुष्टि करें'),
      findsOneWidget,
    );
    expect(
      find.text('500 kg ordered · 0 kg this trip · 500 kg remaining'),
      findsOneWidget,
    );

    final disabledBtn = tester.widget<FilledButton>(
      find.byKey(const Key('yard-confirm-button')),
    );
    expect(disabledBtn.onPressed, isNull);

    await tester.enterText(
      find.byKey(const Key('yard-vehicle-input')),
      'MH-04-ZZ-1111',
    );
    await tester.enterText(find.byKey(const Key('yard-gross-input')), '1500');
    await tester.enterText(find.byKey(const Key('yard-tare-input')), '1200');
    await tester.enterText(
      find.byKey(const Key('yard-allocated-input')),
      '300',
    );
    await tester.pumpAndSettle();

    expect(
      find.text('500 kg ordered · 300 kg this trip · 200 kg remaining'),
      findsOneWidget,
    );
    final enabledBtn = tester.widget<FilledButton>(
      find.byKey(const Key('yard-confirm-button')),
    );
    expect(enabledBtn.onPressed, isNotNull);
  });

  testWidgets('invokes draft preservation callback on edit and explicit save (T23)',
      (tester) async {
    final savedDrafts = <YardDraft>[];
    await _pumpYardScreen(
      tester,
      orderedKg: 500,
      onSaveDraft: savedDrafts.add,
    );

    await tester.enterText(
      find.byKey(const Key('yard-vehicle-input')),
      'KA-01-MN-4321',
    );
    await tester.enterText(find.byKey(const Key('yard-gross-input')), '2000');
    await tester.pumpAndSettle();

    expect(savedDrafts, isNotEmpty);
    expect(savedDrafts.last.vehicleNo, 'KA-01-MN-4321');
    expect(savedDrafts.last.grossKg, 2000);
    expect(savedDrafts.last.lastSavedAt, isNotNull);

    final countBeforeSaveTap = savedDrafts.length;
    await tester.ensureVisible(find.byKey(const Key('yard-save-draft-button')));
    await tester.tap(find.byKey(const Key('yard-save-draft-button')));
    await tester.pumpAndSettle();

    expect(savedDrafts.length, greaterThan(countBeforeSaveTap));
  });

  testWidgets('blocks excess allocation without hold notice (T21)',
      (tester) async {
    await _pumpYardScreen(
      tester,
      orderedKg: 500,
      holdNoticePresent: false,
    );

    await tester.enterText(
      find.byKey(const Key('yard-vehicle-input')),
      'MH-12-EX-0001',
    );
    await tester.enterText(find.byKey(const Key('yard-gross-input')), '2000');
    await tester.enterText(find.byKey(const Key('yard-tare-input')), '1000');
    await tester.enterText(
      find.byKey(const Key('yard-allocated-input')),
      '600',
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('yard-excess-error')), findsOneWidget);
    final confirmBtn = find.byKey(const Key('yard-confirm-button'));
    await tester.scrollUntilVisible(
      confirmBtn,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    final button = tester.widget<FilledButton>(confirmBtn);
    expect(button.onPressed, isNull);
  });
}
