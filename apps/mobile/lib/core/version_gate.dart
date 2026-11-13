import 'package:flutter/material.dart';

List<int> _parse(String v) {
  final parts = v.split('.');
  if (parts.length != 3) throw FormatException('Invalid version', v);
  return parts.map((p) {
    if (!RegExp(r'^\d+$').hasMatch(p)) {
      throw FormatException('Invalid version', v);
    }
    return int.parse(p);
  }).toList();
}

/// True when [current] >= [minSupported] (numeric major.minor.patch compare).
bool isSupported(String current, String minSupported) {
  final c = _parse(current);
  final m = _parse(minSupported);
  for (var i = 0; i < 3; i++) {
    if (c[i] != m[i]) return c[i] > m[i];
  }
  return true;
}

class UpdateRequiredScreen extends StatelessWidget {
  const UpdateRequiredScreen({super.key});

  @override
  Widget build(BuildContext context) => const Scaffold(
    body: Center(
      child: Text('به‌روزرسانی لازم است', style: TextStyle(fontSize: 20)),
    ),
  );
}

/// Blocks the app when below the minimum version. Fails open if the fetch fails.
class VersionGate extends StatefulWidget {
  const VersionGate({
    super.key,
    required this.fetchMinVersion,
    required this.current,
    required this.child,
  });

  final Future<String> Function() fetchMinVersion;
  final String current;
  final Widget child;

  @override
  State<VersionGate> createState() => _VersionGateState();
}

class _VersionGateState extends State<VersionGate> {
  late final Future<bool> _supported = _check();

  Future<bool> _check() async {
    try {
      return isSupported(widget.current, await widget.fetchMinVersion());
    } catch (_) {
      return true; // fail open: an outage must not lock users out
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<bool>(
    future: _supported,
    builder: (context, snap) {
      if (!snap.hasData) {
        return const Center(child: CircularProgressIndicator());
      }
      return snap.data! ? widget.child : const UpdateRequiredScreen();
    },
  );
}
