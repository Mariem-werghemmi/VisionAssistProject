import 'package:flutter/material.dart';

import 'src/home_screen.dart';
import 'src/tracker_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Déclare le service d'arrière-plan (il ne démarre pas tout seul).
  await TrackerService.configure();
  runApp(const VisionAssistTrackerApp());
}

class VisionAssistTrackerApp extends StatelessWidget {
  const VisionAssistTrackerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VisionAssist Tracker',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorSchemeSeed: const Color(0xFF0B5CAD),
        useMaterial3: true,
      ),
      home: const HomeScreen(),
    );
  }
}
