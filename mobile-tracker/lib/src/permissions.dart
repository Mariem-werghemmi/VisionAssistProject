import 'dart:io';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Demande les autorisations dans l'ordre imposé par Android/iOS, en expliquant
/// AVANT chaque fenêtre système quoi choisir.
///
/// Renvoie false seulement si le suivi est impossible (GPS éteint ou
/// localisation refusée). « Toujours », notifications et batterie sont
/// fortement conseillés mais non bloquants : un service de premier plan de type
/// « location » démarré depuis l'app peut déjà localiser écran verrouillé.
Future<bool> ensureTrackingPermissions(BuildContext context) async {
  // 1. GPS du téléphone activé ?
  if (!await Geolocator.isLocationServiceEnabled()) {
    if (!context.mounted) return false;
    await _explain(
      context,
      title: 'Localisation désactivée',
      body: 'Le GPS du téléphone est éteint.\n\n'
          'Activez « Localisation » dans les réglages, revenez ici, '
          'puis appuyez à nouveau sur DÉMARRER.',
      button: 'Ouvrir les réglages',
    );
    await Geolocator.openLocationSettings();
    return false;
  }

  // 2. Localisation pendant l'utilisation (préalable obligatoire à « toujours »).
  var whenInUse = await Permission.locationWhenInUse.status;
  if (!whenInUse.isGranted) {
    if (!whenInUse.isPermanentlyDenied) {
      if (!context.mounted) return false;
      await _explain(
        context,
        title: 'Autoriser la localisation',
        body: 'VisionAssist transmet la position du porteur à ses proches.\n\n'
            'Dans la fenêtre suivante, choisissez :\n'
            '• « Lorsque vous utilisez l\'appli » (ou « Autoriser »)\n'
            '• et laissez « Position exacte » activée.',
      );
      whenInUse = await Permission.locationWhenInUse.request();
    }
    if (!whenInUse.isGranted) {
      if (!context.mounted) return false;
      await _offerAppSettings(
        context,
        title: 'Localisation refusée',
        body: 'Sans accès à la localisation, la position ne peut pas être envoyée.\n\n'
            'Ouvrez les réglages de l\'application → Autorisations → Localisation, '
            'puis choisissez « Toujours autoriser ».',
      );
      return false;
    }
  }

  // 3. Position exacte (Android 12+ / iOS 14+ permettent « approximative »).
  if (await Geolocator.getLocationAccuracy() == LocationAccuracyStatus.reduced) {
    if (!context.mounted) return false;
    await _offerAppSettings(
      context,
      title: 'Position approximative',
      body: 'La position est seulement approximative (plusieurs centaines de mètres).\n\n'
          'Pour guider le porteur, activez « Position exacte » dans les réglages '
          'de l\'application → Localisation.',
    );
  }

  // 4. Localisation « toujours » (arrière-plan).
  if (!await Permission.locationAlways.isGranted) {
    if (!context.mounted) return false;
    final go = await _ask(
      context,
      title: 'Écran verrouillé',
      body: 'Pour que la position continue d\'être envoyée quand l\'écran est '
          'verrouillé ou l\'application fermée, choisissez :\n\n'
          '• Android : « Toujours autoriser » (la page des réglages va s\'ouvrir, '
          'sélectionnez l\'option puis revenez avec le bouton Retour)\n'
          '• iPhone : « Toujours autoriser » / « Passer à Toujours »',
      yes: 'Continuer',
      no: 'Plus tard',
    );
    if (go) await Permission.locationAlways.request();
  }

  if (Platform.isAndroid) {
    // 5. Notifications (Android 13+) : la notification permanente est le signe
    //    visible que le suivi tourne.
    if (!await Permission.notification.isGranted) {
      if (!context.mounted) return false;
      await _explain(
        context,
        title: 'Notification de suivi',
        body: 'Android affiche une notification permanente tant que la position '
            'est partagée. Choisissez « Autoriser » dans la fenêtre suivante.',
      );
      await Permission.notification.request();
    }

    // 6. Optimisation batterie : demandée une seule fois (Samsung, Xiaomi,
    //    Huawei… coupent sinon les services en arrière-plan).
    final prefs = await SharedPreferences.getInstance();
    if (!(prefs.getBool('battery_asked') ?? false) &&
        !await Permission.ignoreBatteryOptimizations.isGranted) {
      await prefs.setBool('battery_asked', true);
      if (!context.mounted) return false;
      final go = await _ask(
        context,
        title: 'Économie de batterie',
        body: 'Certains téléphones arrêtent les applications en arrière-plan pour '
            'économiser la batterie, ce qui interromprait le suivi.\n\n'
            'Dans la fenêtre suivante, choisissez « Autoriser » '
            '(ou « Sans restriction »).',
        yes: 'Continuer',
        no: 'Ignorer',
      );
      if (go) await Permission.ignoreBatteryOptimizations.request();
    }
  }

  return true;
}

Future<void> _explain(
  BuildContext context, {
  required String title,
  required String body,
  String button = 'Compris',
}) {
  return showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (c) => AlertDialog(
      title: Text(title),
      content: Text(body),
      actions: [
        FilledButton(onPressed: () => Navigator.pop(c), child: Text(button)),
      ],
    ),
  );
}

Future<bool> _ask(
  BuildContext context, {
  required String title,
  required String body,
  required String yes,
  required String no,
}) async {
  final answer = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (c) => AlertDialog(
      title: Text(title),
      content: Text(body),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: Text(no)),
        FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(yes)),
      ],
    ),
  );
  return answer ?? false;
}

Future<void> _offerAppSettings(
  BuildContext context, {
  required String title,
  required String body,
}) async {
  final go = await _ask(context, title: title, body: body, yes: 'Ouvrir les réglages', no: 'Fermer');
  if (go) await openAppSettings();
}
