import 'package:flutter/material.dart';
import 'models.dart';
import 'theme.dart';
import 'widgets.dart';

class ActionField {
  const ActionField({
    required this.name,
    required this.label,
    this.hint,
    this.initialValue = '',
    this.required = true,
    this.isDecimal = false,
    this.allowZero = false,
    this.uppercase = false,
    this.options,
  });

  final String name;
  final String label;
  final String? hint;
  final String initialValue;
  final bool required;
  final bool isDecimal;
  final bool allowZero;
  final bool uppercase;
  final List<String>? options;
}

Future<bool> showActionFormSheet({
  required BuildContext context,
  required String title,
  String? subtitle,
  required List<ActionField> fields,
  String submitLabel = 'Save',
  required Future<void> Function(Map<String, String> values) onSubmit,
}) async {
  final result = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _ActionFormSheet(
      title: title,
      subtitle: subtitle,
      fields: fields,
      submitLabel: submitLabel,
      onSubmit: onSubmit,
    ),
  );
  return result == true;
}

class _ActionFormSheet extends StatefulWidget {
  const _ActionFormSheet({
    required this.title,
    this.subtitle,
    required this.fields,
    required this.submitLabel,
    required this.onSubmit,
  });

  final String title;
  final String? subtitle;
  final List<ActionField> fields;
  final String submitLabel;
  final Future<void> Function(Map<String, String> values) onSubmit;

  @override
  State<_ActionFormSheet> createState() => _ActionFormSheetState();
}

class _ActionFormSheetState extends State<_ActionFormSheet> {
  final Map<String, TextEditingController> _controllers = {};
  final Map<String, String> _selected = {};
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    for (final f in widget.fields) {
      if (f.options != null && f.options!.isNotEmpty) {
        _selected[f.name] =
            f.initialValue.isNotEmpty && f.options!.contains(f.initialValue)
                ? f.initialValue
                : f.options!.first;
      } else {
        _controllers[f.name] = TextEditingController(text: f.initialValue);
      }
    }
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    final values = <String, String>{};

    for (final f in widget.fields) {
      if (f.options != null && f.options!.isNotEmpty) {
        values[f.name] = _selected[f.name] ?? f.options!.first;
        continue;
      }
      final raw = _controllers[f.name]?.text.trim() ?? '';
      if (f.required && raw.isEmpty) {
        setState(() => _error = 'Enter ${f.label.toLowerCase()}.');
        return;
      }
      if (f.isDecimal && raw.isNotEmpty) {
        final parsed = double.tryParse(raw);
        if (parsed == null || parsed.isNaN || parsed.isInfinite) {
          setState(() => _error = '${f.label} must be a valid number.');
          return;
        }
        if (parsed < 0 || (!f.allowZero && parsed == 0)) {
          setState(
            () => _error = f.allowZero
                ? '${f.label} cannot be negative.'
                : '${f.label} must be greater than zero.',
          );
          return;
        }
      }
      values[f.name] = raw;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      await widget.onSubmit(values);
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on PilotApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _submitting = false;
      });
    } catch (err) {
      if (!mounted) return;
      final detail = err.toString().replaceFirst(RegExp(r'^Exception:\s*'), '').trim();
      setState(() {
        _error = detail.isNotEmpty ? detail : 'Request failed. Please try again.';
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
            if (widget.subtitle != null) ...[
              const SizedBox(height: 4),
              Text(
                widget.subtitle!,
                style: const TextStyle(fontSize: 13, color: AppTokens.muted),
              ),
            ],
            const SizedBox(height: 16),
            for (final f in widget.fields) ...[
              if (f.options != null && f.options!.isNotEmpty)
                DropdownButtonFormField<String>(
                  initialValue: _selected[f.name],
                  decoration: InputDecoration(labelText: f.label),
                  items: f.options!
                      .map((o) => DropdownMenuItem(value: o, child: Text(o)))
                      .toList(),
                  onChanged: _submitting
                      ? null
                      : (v) {
                          if (v != null) setState(() => _selected[f.name] = v);
                        },
                )
              else
                TextField(
                  controller: _controllers[f.name],
                  enabled: !_submitting,
                  keyboardType: f.isDecimal
                      ? const TextInputType.numberWithOptions(decimal: true)
                      : TextInputType.text,
                  textCapitalization: f.uppercase
                      ? TextCapitalization.characters
                      : TextCapitalization.none,
                  decoration: InputDecoration(
                    labelText: f.required ? f.label : '${f.label} (optional)',
                    hintText: f.hint,
                  ),
                ),
              const SizedBox(height: 12),
            ],
            if (_error != null) ...[
              StatusBanner(
                icon: Icons.error_outline_rounded,
                label: _error!,
                color: AppTokens.error,
                backgroundColor: const Color(0xFFFEECEE),
              ),
              const SizedBox(height: 12),
            ],
            FilledButton(
              onPressed: _submitting ? null : _submit,
              child: _submitting
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        color: Colors.white,
                      ),
                    )
                  : Text(widget.submitLabel),
            ),
          ],
        ),
      ),
    );
  }
}
