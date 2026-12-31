import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../action_form_sheet.dart';
import '../api_client.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

const List<String> _ownerAssignableRoles = [
  'OWNER',
  'ADMIN',
  'ACCOUNTANT',
  'YARD',
  'SALES',
  'DEALER',
];

const List<String> _adminAssignableRoles = [
  'ADMIN',
  'ACCOUNTANT',
  'YARD',
  'SALES',
  'DEALER',
];

class TeamScreen extends ConsumerWidget {
  const TeamScreen({super.key});

  VyapaarApiClient _client(WidgetRef ref) {
    final c = ref.read(pilotApiClientProvider);
    if (c is VyapaarApiClient) return c;
    throw const PilotApiException(
      code: 'UNSUPPORTED_CLIENT',
      message: 'This client does not support membership management.',
    );
  }

  List<String> _parseGodowns(String raw) {
    return raw
        .split(',')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
  }

  Future<void> _openGrantSheet(
    BuildContext context,
    WidgetRef ref,
    SessionState session,
    ScopeKey scope,
  ) async {
    final roles =
        session.role == 'OWNER' ? _ownerAssignableRoles : _adminAssignableRoles;

    final saved = await showActionFormSheet(
      context: context,
      title: 'Add team member',
      subtitle: 'Company: ${session.company}',
      submitLabel: 'Grant access',
      fields: [
        const ActionField(
          name: 'authSubject',
          label: 'Auth subject (user ID)',
          hint: 'Neon Auth user UUID',
        ),
        const ActionField(
          name: 'displayName',
          label: 'Display name',
          hint: 'e.g. Rajesh Kumar',
          required: false,
        ),
        ActionField(
          name: 'role',
          label: 'Role',
          initialValue: 'SALES',
          options: roles,
        ),
        const ActionField(
          name: 'allLocations',
          label: 'All locations',
          initialValue: 'true',
          options: ['true', 'false'],
        ),
        const ActionField(
          name: 'godownCodes',
          label: 'Godown codes (comma-separated)',
          hint: 'A, B',
          required: false,
          uppercase: true,
        ),
      ],
      onSubmit: (v) async {
        final godowns = _parseGodowns(v['godownCodes'] ?? '');
        await _client(ref).grantMembership(
          token: session.token,
          company: session.company,
          body: {
            'authSubject': v['authSubject'],
            if ((v['displayName'] ?? '').isNotEmpty)
              'displayName': v['displayName'],
            'role': v['role'],
            'allLocations': v['allLocations'] == 'true',
            if (godowns.isNotEmpty) 'godownCodes': godowns,
          },
        );
      },
    );

    if (saved && context.mounted) {
      ref.invalidate(membershipsProvider(scope));
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Membership saved')),
      );
    }
  }

  Future<void> _openEditSheet(
    BuildContext context,
    WidgetRef ref,
    SessionState session,
    ScopeKey scope,
    Map<String, dynamic> m,
  ) async {
    final roles =
        session.role == 'OWNER' ? _ownerAssignableRoles : _adminAssignableRoles;
    final id = m['id'].toString();
    final currentRole = (m['role'] ?? 'SALES').toString();
    final godowns = m['godownCodes'] is List
        ? (m['godownCodes'] as List).join(', ')
        : '';

    final saved = await showActionFormSheet(
      context: context,
      title: 'Edit member',
      subtitle: (m['displayName'] ?? m['authSubject'] ?? id).toString(),
      submitLabel: 'Update',
      fields: [
        ActionField(
          name: 'role',
          label: 'Role',
          initialValue: roles.contains(currentRole) ? currentRole : roles.first,
          options: roles,
        ),
        ActionField(
          name: 'active',
          label: 'Active',
          initialValue: (m['active'] == false) ? 'false' : 'true',
          options: const ['true', 'false'],
        ),
        ActionField(
          name: 'allLocations',
          label: 'All locations',
          initialValue: (m['allLocations'] == true) ? 'true' : 'false',
          options: const ['true', 'false'],
        ),
        ActionField(
          name: 'godownCodes',
          label: 'Godown codes (comma-separated)',
          initialValue: godowns,
          hint: 'A, B',
          required: false,
          uppercase: true,
        ),
      ],
      onSubmit: (v) async {
        final expectedVersion = m['version'] is int
            ? m['version'] as int
            : int.tryParse('${m['version'] ?? ''}');
        await _client(ref).updateMembership(
          token: session.token,
          company: session.company,
          membershipId: id,
          body: {
            'role': v['role'],
            'active': v['active'] == 'true',
            'allLocations': v['allLocations'] == 'true',
            'godownCodes': _parseGodowns(v['godownCodes'] ?? ''),
            if (expectedVersion != null) 'expectedVersion': expectedVersion,
          },
        );
      },
    );

    if (saved && context.mounted) {
      ref.invalidate(membershipsProvider(scope));
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Membership updated')),
      );
    }
  }

  Future<void> _revoke(
    BuildContext context,
    WidgetRef ref,
    SessionState session,
    ScopeKey scope,
    Map<String, dynamic> m,
  ) async {
    final label = (m['displayName'] ?? m['authSubject'] ?? m['id']).toString();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Revoke membership?'),
        content: Text('Remove access for $label in ${session.company}?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppTokens.error),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Revoke'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await _client(ref).revokeMembership(
        token: session.token,
        company: session.company,
        membershipId: m['id'].toString(),
      );
      if (!context.mounted) return;
      ref.invalidate(membershipsProvider(scope));
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Membership revoked')),
      );
    } on PilotApiException catch (err) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(err.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final membersAsync = ref.watch(membershipsProvider(scope));
    final canManage = session.role == 'OWNER' || session.role == 'ADMIN';

    return Scaffold(
      appBar: AppBar(title: const Text('Team & Access')),
      floatingActionButton: canManage
          ? FloatingActionButton.extended(
              onPressed: () => _openGrantSheet(context, ref, session, scope),
              icon: const Icon(Icons.person_add_alt_1_rounded),
              label: const Text('Add member'),
            )
          : null,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(membershipsProvider(scope));
            await ref
                .read(membershipsProvider(scope).future)
                .then<void>((_) {}, onError: (_) {});
          },
          child: membersAsync.when(
            skipLoadingOnReload: false,
            skipLoadingOnRefresh: false,
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (error, _) => ApiErrorView(
              error: error,
              fallbackTitle: 'Could not load team members',
              onRetry: () => ref.invalidate(membershipsProvider(scope)),
            ),
            data: (data) {
              final raw = data['items'];
              final items = raw is List
                  ? raw
                      .whereType<Map>()
                      .map((e) => Map<String, dynamic>.from(e))
                      .toList()
                  : const <Map<String, dynamic>>[];

              if (items.isEmpty) {
                return ListView(
                  padding: const EdgeInsets.all(24),
                  children: const [
                    SizedBox(height: 60),
                    Text(
                      'No members found.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: AppTokens.muted),
                    ),
                  ],
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
                itemCount: items.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  final m = items[index];
                  final role = (m['role'] ?? 'UNKNOWN').toString();
                  final active = m['active'] != false;
                  final allLoc = m['allLocations'] == true;
                  final godowns = m['godownCodes'] is List
                      ? (m['godownCodes'] as List).join(', ')
                      : '';
                  final canEditRow =
                      canManage && (session.role == 'OWNER' || role != 'OWNER');

                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  (m['displayName'] ?? m['authSubject'] ?? '—')
                                      .toString(),
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                    color: AppTokens.ink,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: active
                                      ? const Color(0xFFEBF2FC)
                                      : const Color(0xFFFEECEE),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  active ? role : '$role · Inactive',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: active
                                        ? AppTokens.primary
                                        : AppTokens.error,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            allLoc
                                ? 'All godowns'
                                : (godowns.isEmpty
                                    ? 'No godowns assigned'
                                    : 'Godowns: $godowns'),
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppTokens.muted,
                            ),
                          ),
                          if (canEditRow) ...[
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              children: [
                                OutlinedButton(
                                  onPressed: () => _openEditSheet(
                                    context,
                                    ref,
                                    session,
                                    scope,
                                    m,
                                  ),
                                  child: const Text('Edit'),
                                ),
                                if (active)
                                  TextButton(
                                    style: TextButton.styleFrom(
                                      foregroundColor: AppTokens.error,
                                    ),
                                    onPressed: () =>
                                        _revoke(context, ref, session, scope, m),
                                    child: const Text('Revoke'),
                                  ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ),
    );
  }
}
