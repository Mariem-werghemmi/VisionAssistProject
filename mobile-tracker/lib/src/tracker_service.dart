import 'dart:async';
import 'dart:io';
import 'dart:ui';

import 'package:battery_plus/battery_plus.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_background_service/flutter_background_service.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'position_queue.dart';
import 'position_sender.dart';
import 'settings_store.dart';
import 'tracker_state.dart';

/// Fréquence d'envoi (spécification : 3 à 5 s).
const sendInterval = Duration(seconds: 4);

/// Nombre max de positions envoyées par cycle quand on rattrape un retard
/// (au retour du réseau) : ~7 positions/s, sans bloquer les cycles suivants.
const maxSendsPerTick = 30;

/// Lecture de la batterie au plus toutes les 60 s (elle varie lentement).
const batteryReadInterval = Duration(seconds: 60);

/// API utilisée par l'écran (isolate principal).
class TrackerService {
  static final _service = FlutterBackgroundService();

  static Future<void> configure() async {
    await _service.configure(
      androidConfiguration: AndroidConfiguration(
        onStart: onStart,
        autoStart: false,
        autoStartOnBoot: false,
        isForegroundMode: true,
        // Canal de notification par défaut du plugin (créé automatiquement).
        initialNotificationTitle: 'VisionAssist – suivi actif',
        initialNotificationContent: 'Démarrage du suivi GPS…',
        foregroundServiceNotificationId: 4242,
        foregroundServiceTypes: [AndroidForegroundType.location],
      ),
      iosConfiguration: IosConfiguration(
        autoStart: false,
        onForeground: onStart,
        onBackground: onIosBackground,
      ),
    );
  }

  static Future<bool> isRunning() => _service.isRunning();
  static Future<bool> start() => _service.startService();
  static void stop() => _service.invoke('stop');
  static void requestUpdate() => _service.invoke('requestUpdate');

  static Stream<TrackerState> get updates => _service
      .on('update')
      .where((m) => m != null)
      .map((m) => TrackerState.fromMap(m!));
}

// ───────────────────────── Isolate d'arrière-plan ─────────────────────────

@pragma('vm:entry-point')
Future<bool> onIosBackground(ServiceInstance service) async {
  WidgetsFlutterBinding.ensureInitialized();
  DartPluginRegistrant.ensureInitialized();
  return true;
}

@pragma('vm:entry-point')
Future<void> onStart(ServiceInstance service) async {
  DartPluginRegistrant.ensureInitialized();
  await _Tracker(service).run();
}

class _Tracker {
  _Tracker(this._service);

  final ServiceInstance _service;

  PositionQueue? _queue;
  PositionSender? _sender;
  StreamSubscription<Position>? _gpsSub;
  Timer? _timer;

  final Battery _battery = Battery();
  int? _batteryLevel;
  DateTime? _batteryReadAt;

  Position? _lastFix;
  PendingPosition? _lastSent;
  DateTime? _lastSentAt;
  TrackerHealth _health = TrackerHealth.starting;
  String _message = 'Démarrage…';
  bool _flushing = false;
  bool _stopped = false;

  Future<void> run() async {
    _service.on('stop').listen((_) => _stop());
    _service.on('requestUpdate').listen((_) => _publish());

    final service = _service;
    if (service is AndroidServiceInstance) {
      await service.setAsForegroundService();
    }

    final settings = await SettingsStore.load();
    if (!settings.isComplete) {
      _health = TrackerHealth.error;
      _message = 'URL ou token manquant';
      await _stop();
      return;
    }

    _sender = PositionSender(serverUrl: settings.serverUrl, token: settings.token);
    // Reprend les positions non envoyées lors d'une session précédente.
    _queue = await PositionQueue.load(await SharedPreferences.getInstance());

    _listenGps();
    _timer = Timer.periodic(sendInterval, (_) => _tick());
    _publish();
  }

  // ── GPS ──

  void _listenGps() {
    if (_stopped) return;
    _gpsSub = Geolocator.getPositionStream(locationSettings: _locationSettings()).listen(
      (fix) => _lastFix = fix,
      onError: (Object e) {
        _health = TrackerHealth.error;
        _message = e is LocationServiceDisabledException
            ? 'GPS désactivé : activez la localisation'
            : 'GPS indisponible (autorisation retirée ?)';
        _publish();
        // On relance l'écoute après une pause : le GPS peut revenir.
        _gpsSub?.cancel();
        _gpsSub = null;
        Timer(const Duration(seconds: 10), _listenGps);
      },
      cancelOnError: true,
    );
  }

  LocationSettings _locationSettings() {
    if (Platform.isAndroid) {
      return AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 0,
        intervalDuration: const Duration(seconds: 2),
      );
    }
    if (Platform.isIOS) {
      return AppleSettings(
        accuracy: LocationAccuracy.best,
        distanceFilter: 0,
        activityType: ActivityType.fitness, // piéton
        pauseLocationUpdatesAutomatically: false,
        allowBackgroundLocationUpdates: true,
        showBackgroundLocationIndicator: true, // barre bleue iOS
      );
    }
    return const LocationSettings(accuracy: LocationAccuracy.high);
  }

  // ── Cycle d'envoi ──

  Future<void> _tick() async {
    final queue = _queue;
    if (_stopped || queue == null) return;

    await _readBattery();
    final fix = _lastFix;
    if (fix != null) {
      // Toujours la dernière mesure connue, avec l'heure de la mesure GPS
      // (et non l'heure d'envoi : une position rattrapée garde sa vraie date).
      queue.add(PendingPosition(
        latitude: fix.latitude,
        longitude: fix.longitude,
        timestamp: fix.timestamp,
        batteryLevel: _batteryLevel,
      ));
    } else if (_health == TrackerHealth.starting) {
      _health = TrackerHealth.waitingGps;
      _message = 'Recherche du signal GPS…';
    }

    await _flush();
    await queue.save();
    _publish();
  }

  /// Met à jour le niveau de batterie ; une erreur ne bloque jamais l'envoi des positions.
  Future<void> _readBattery() async {
    final readAt = _batteryReadAt;
    if (readAt != null && DateTime.now().difference(readAt) < batteryReadInterval) return;
    _batteryReadAt = DateTime.now();
    try {
      final level = await _battery.batteryLevel;
      _batteryLevel = (level >= 0 && level <= 100) ? level : null;
    } catch (_) {
      // Plateforme sans batterie lisible : on garde la dernière valeur connue.
    }
  }

  Future<void> _flush() async {
    final queue = _queue;
    final sender = _sender;
    // Un envoi lent (timeout 10 s) ne doit pas chevaucher le cycle suivant.
    if (queue == null || sender == null || _flushing) return;
    _flushing = true;
    try {
      var sent = 0;
      while (!_stopped && queue.isNotEmpty && sent < maxSendsPerTick) {
        final item = queue.first;
        final result = await sender.send(item);
        switch (result.outcome) {
          case SendOutcome.ok:
            queue.removeFirst();
            sent++;
            _lastSent = item;
            _lastSentAt = DateTime.now();
            _health = TrackerHealth.ok;
            _message = queue.isEmpty
                ? 'Position envoyée'
                : 'Rattrapage : ${queue.length} position(s) en attente';
          case SendOutcome.rejected:
            queue.removeFirst();
            _health = TrackerHealth.error;
            _message = '${result.detail}, ignorée';
          case SendOutcome.unauthorized:
            _health = TrackerHealth.error;
            _message = result.detail;
            return;
          case SendOutcome.retryLater:
            _health = TrackerHealth.offline;
            _message = '${result.detail} – nouvel essai dans ${sendInterval.inSeconds} s';
            return;
        }
      }
    } finally {
      _flushing = false;
    }
  }

  // ── Publication de l'état (écran + notification) ──

  TrackerState get _state => TrackerState(
        running: !_stopped,
        health: _stopped ? TrackerHealth.stopped : _health,
        message: _message,
        lastLat: _lastSent?.latitude,
        lastLng: _lastSent?.longitude,
        lastSentAt: _lastSentAt,
        queueSize: _queue?.length ?? 0,
      );

  void _publish() {
    final state = _state;
    _service.invoke('update', state.toMap());
    final service = _service;
    if (!_stopped && service is AndroidServiceInstance) {
      service.setForegroundNotificationInfo(
        title: 'VisionAssist – suivi actif',
        content: state.notificationText,
      );
    }
  }

  Future<void> _stop() async {
    if (_stopped) return;
    _stopped = true;
    _timer?.cancel();
    await _gpsSub?.cancel();
    // Ce qui n'a pas pu partir sera renvoyé au prochain démarrage.
    await _queue?.save(force: true);
    _sender?.close();
    if (_health != TrackerHealth.error) _message = 'Suivi arrêté';
    _publish();
    await _service.stopSelf();
  }
}
