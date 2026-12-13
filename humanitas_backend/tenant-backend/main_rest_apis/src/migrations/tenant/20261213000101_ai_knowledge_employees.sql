-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): Employees list and employee page, and the employee
-- Biometric ID (featureslist: Employee Lifecycle & Profiles, Biometric & Mobile Attendance).
-- Shared by HR and ERP. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'users', 'Employees and the employee page', '/employees/:id', 'UserDetailScreen', 'Home -> Employees -> tap an employee', 'both',
  'Employees are the people HR manages; they need the HRMS module. A user is a login account and is not always an employee (an administrator or an accountant may not be), and an employee may have no login (a worker who only punches on a terminal). The Employees menu (formerly Directory) lists employees only; System -> Users lists every login account. When adding someone, tick Employee to manage them in HR and untick Can log in for a person without a login. Clicking an employee opens the employee page with everything about the employee by category: Work (position, department, role, employment type, hire date, Biometric ID), Contact, Personal (birth date, gender, marital status, nationality, national ID, emergency contact), Pay & Bank (only with payroll access), Biometrics, Documents and Account (login email, password set, last login). Edit opens the employee form.',
  $kb$["open_employee_page", "edit_employee", "view_employee_documents"]$kb$::jsonb,
  $kb$[{"label": "Employees", "location": "HR menu (web) and Home -> Employees (mobile)"}, {"label": "Edit", "location": "Top right of the employee page"}, {"label": "Biometrics", "location": "Tab on the employee page"}]$kb$::jsonb,
  $kb$["view_users", "edit_users"]$kb$::jsonb,
  $kb${"web": ["Open Employees from the HR menu (HRMS).", "To add someone, click Add Employee; untick Can log in if the person will not sign in (email and password are then not needed).", "Click an employee's row (or ... -> View Details) to open the employee page.", "Use the tabs Work, Personal, Pay & Bank, Biometrics, Documents and Account to see each category.", "Click Edit to change the employee's details."], "mobile": ["On Home, tap Employees.", "Tap an employee to open the employee page.", "Swipe between Work, Personal, Biometrics and Attendance."]}$kb$::jsonb
),
(
  'devices', 'Employee Biometric ID and registered biometrics', '/employees/:id', 'UserDetailScreen', 'Home -> Employees -> employee -> Biometrics', 'both',
  'Every employee has a Biometric ID: the number they have on every biometric terminal. It is given automatically when the employee is created (the next free number, never reused, never shared by two employees). HR can change it on the employee page (Biometrics -> Change) to match a number the employee already has on a terminal; a number another employee has is refused. Terminals get a changed number on the next Sync Users. A punch on any authorized terminal is matched by the Biometric ID, even before Sync Users has run on that terminal. The Biometrics tab shows whether a fingerprint, palm, face or card is registered, the card number and the terminals the employee is on.',
  $kb$["view_biometric_id", "change_biometric_id", "view_registered_biometrics"]$kb$::jsonb,
  $kb$[{"label": "Change", "location": "Employee page -> Biometrics -> Biometric ID"}, {"label": "Sync Users", "location": "Devices page, on each terminal"}]$kb$::jsonb,
  $kb$["view_users", "edit_users", "view_devices"]$kb$::jsonb,
  $kb${"web": ["Open Employees and click the employee.", "Open the Biometrics tab to see the Biometric ID and whether fingerprint, palm, face or card is registered.", "To change the number, click Change, type 1 to 9 digits and click Save (a number another employee has is refused).", "On Devices, click Sync Users on each terminal so it gets the new number."], "mobile": ["On Home, tap Employees and tap the employee.", "Open the Biometrics tab to see the Biometric ID, the registered fingerprint, palm, face or card and the terminals.", "Change the number on the web employee page."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
