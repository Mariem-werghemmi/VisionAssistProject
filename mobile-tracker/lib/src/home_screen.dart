import 'dart:async';

import 'package:flutter/material.dart';

import 'permissions.dart';
import 'settings_store.dart';
import 'tracker_service.dart';
import 'tracker_state.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _urlCtrl = TextEditingController();
  final _tokenCtrl = TextEditingController();
  StreamSubscription<TrackerState>? _sub;

  TrackerState _state = TrackerState.stopped;
  bool _running = false;
  bool _busy = false;
  bool _showToken = false;
  String? _formError;

  @override
  void initState() {
    super.initState();
    _sub = TrackerService.updates.listen((s) {
      if (!mounted) return;
      setState(() {
        _state = s;
        _running = s.running;
      });
    });
    _init();
  }

  Future<void> _init() async {
    final settings = await SettingsStore.load();
    final running = await TrackerService.isRunning();
    if (!mounted) return;
    setState(() {
      _urlCtrl.text = settings.serverUrl;
      _tokenCtrl.text = settings.token;
      _running = running;
    });
    // L'app a été rouverte pendant que le service tournait : on récupère l'état.
    if (running) TrackerService.requestUpdate();
  }

  @override
  void dispose() {
    _sub?.cancel();
    _urlCtrl.dispose();
    _tokenCtrl.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    final settings = TrackerSettings(serverUrl: _urlCtrl.text.trim(), token: _tokenCtrl.text.trim());
    final urlError = TrackerSettings.validateUrl(settings.serverUrl);
    setState(() {
      _formError = urlError ?? (settings.token.isEmpty ? 'Le token est obligatoire' : null);
    });
    if (_formError != null) return;

    setState(() => _busy = true);
    try {
      await SettingsStore.save(settings);
      if (!mounted) return;
      if (!await ensureTrackingPermissions(context)) return;
      final started = await TrackerService.start();
      if (!mounted) return;
      setState(() {
        _running = started;
        _state = started
            ? const TrackerState(running: true, health: TrackerHealth.starting, message: 'Démarrage…')
            : const TrackerState(
                running: false, health: TrackerHealth.error, message: 'Le service n\'a pas pu démarrer');
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _stop() {
    TrackerService.stop();
    setState(() => _running = false);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('VisionAssist Tracker')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            TextField(
              controller: _urlCtrl,
              enabled: !_running && !_busy,
              keyboardType: TextInputType.url,
              autocorrect: false,
              decoration: const InputDecoration(
                labelText: 'URL du serveur',
                hintText: 'https://api.visionassist.fr',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _tokenCtrl,
              enabled: !_running && !_busy,
              obscureText: !_showToken,
              autocorrect: false,
              enableSuggestions: false,
              decoration: InputDecoration(
                labelText: 'Token du porteur (JWT)',
                border: const OutlineInputBorder(),
                suffixIcon: IconButton(
                  tooltip: _showToken ? 'Masquer le token' : 'Afficher le token',
                  icon: Icon(_showToken ? Icons.visibility_off : Icons.visibility),
                  onPressed: () => setState(() => _showToken = !_showToken),
                ),
              ),
            ),
            if (_formError != null) ...[
              const SizedBox(height: 8),
              Text(_formError!, style: TextStyle(color: scheme.error)),
            ],
            const SizedBox(height: 24),
            SizedBox(
              height: 140,
              child: FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: _running ? const Color(0xFFB3261E) : const Color(0xFF1B7F3B),
                  foregroundColor: Colors.white,
                  textStyle: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                ),
                onPressed: _busy ? null : (_running ? _stop : _start),
                icon: _busy
                    ? const SizedBox.square(
                        dimension: 32, child: CircularProgressIndicator(color: Colors.white))
                    : Icon(_running ? Icons.stop_circle : Icons.play_circle, size: 48),
                label: Text(_running ? 'ARRÊTER' : 'DÉMARRER'),
              ),
            ),
            const SizedBox(height: 24),
            _StatusCard(state: _state, running: _running),
            const SizedBox(height: 16),
            const _PermissionHelp(),
          ],
        ),
      ),
    );
  }
}

class _StatusCard extends StatelessWidget {
  const _StatusCard({required this.state, required this.running});

  final TrackerState state;
  final bool running;

  @override
  Widget build(BuildContext context) {
    final (label, color) = !running
        ? ('ARRÊTÉ', Colors.grey.shade700)
        : switch (state.health) {
            TrackerHealth.ok => ('OK', const Color(0xFF1B7F3B)),
            TrackerHealth.offline => ('HORS LIGNE', const Color(0xFFB26A00)),
            TrackerHealth.error => ('ERREUR', const Color(0xFFB3261E)),
            TrackerHealth.stopped => ('ARRÊTÉ', Colors.grey.shade700),
            TrackerHealth.starting || TrackerHealth.waitingGps => ('EN ATTENTE', const Color(0xFF0B5CAD)),
          };

    final hasPos = state.lastLat != null && state.lastLng != null;
    final text = Theme.of(context).textTheme;

    // liveRegion : TalkBack / VoiceOver annoncent les changements d'état.
    return Semantics(
      liveRegion: true,
      child: Card(
        shape: RoundedRectangleBorder(
          side: BorderSide(color: color, width: 3),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                Icon(Icons.circle, color: color, size: 20),
                const SizedBox(width: 8),
                Text('État : $label',
                    style: text.titleLarge?.copyWith(color: color, fontWeight: FontWeight.bold)),
              ]),
              if (state.message.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(state.message, style: text.bodyLarge),
              ],
              const Divider(height: 24),
              Text('Dernière position envoyée', style: text.titleMedium),
              const SizedBox(height: 4),
              Text(
                hasPos
                    ? '${state.lastLat!.toStringAsFixed(6)}, ${state.lastLng!.toStringAsFixed(6)}\n'
                        'à ${TrackerState.formatTime(state.lastSentAt!)}'
                    : 'Aucune pour l\'instant',
                style: text.bodyLarge?.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
              ),
              if (state.queueSize > 0) ...[
                const SizedBox(height: 8),
                Text('En attente d\'envoi : ${state.queueSize}',
                    style: text.bodyLarge?.copyWith(fontWeight: FontWeight.w600)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PermissionHelp extends StatelessWidget {
  const _PermissionHelp();

  @override
  Widget build(BuildContext context) {
    return const Card(
      child: ExpansionTile(
        leading: Icon(Icons.help_outline),
        title: Text('Quelles autorisations donner ?'),
        childrenPadding: EdgeInsets.fromLTRB(16, 0, 16, 16),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '• Localisation : « Toujours autoriser » et « Position exacte » activée. '
            'Indispensable pour envoyer la position écran verrouillé.\n\n'
            '• Notifications (Android) : « Autoriser ». Une notification permanente '
            'indique que le suivi est actif ; c\'est une obligation d\'Android.\n\n'
            '• Batterie (Android) : « Sans restriction » / « Ne pas optimiser ». '
            'Sinon certains téléphones coupent le suivi au bout de quelques minutes.\n\n'
            '• iPhone : une barre ou pastille bleue en haut de l\'écran signale que la '
            'position est utilisée en arrière-plan. C\'est normal.\n\n'
            'Ne fermez pas l\'application en la balayant depuis le sélecteur '
            'd\'applications sur iPhone : iOS arrêterait le suivi.',
          ),
        ],
      ),
    );
  }
}
