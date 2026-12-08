import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../controllers/consumer_controllers.dart';
import 'calendar_view.dart';
import 'home_view.dart';
import 'profile_view.dart';
import 'wallet_view.dart';

class ConsumerShell extends StatefulWidget {
  const ConsumerShell({super.key});
  @override
  State<ConsumerShell> createState() => _ConsumerShellState();
}

class _ConsumerShellState extends State<ConsumerShell> {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    Get.put(HomeController());
    Get.put(CalendarController());
    Get.put(WalletController());
    Get.put(ProfileController());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(index: _tab, children: const [HomeView(), CalendarView(), WalletView(), ProfileView()]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) {
          setState(() => _tab = i);
          if (i == 1) Get.find<CalendarController>().load();
          if (i == 2) Get.find<WalletController>().load();
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.calendar_month_outlined), selectedIcon: Icon(Icons.calendar_month), label: 'Calendar'),
          NavigationDestination(icon: Icon(Icons.account_balance_wallet_outlined), selectedIcon: Icon(Icons.account_balance_wallet), label: 'Wallet'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    );
  }
}
