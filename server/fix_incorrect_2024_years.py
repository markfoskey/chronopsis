#!/usr/bin/env python3
"""
Script to fix incorrect year values in BritishAndAmericanNovels.csv.
Corrects rows where year is 2024 but the date column shows a different historical year.
This fixes the bug where the dateutil fuzzy parser misinterpreted years as day numbers.
"""

import csv
import re
import sys

def extract_year(s):
    """Extract the first 4-digit year from a string."""
    match = re.search(r'(?:^|\D)(\d{4})(?=.|$)', str(s))
    return int(match.group(1)) if match else None

def fix_csv(input_file, output_file=None):
    """Fix incorrect year values in CSV file."""
    if output_file is None:
        output_file = input_file

    rows = []
    fixed_count = 0

    # Read the CSV
    with open(input_file, 'r', encoding='utf-8') as f:
        reader = csv.reader(f)
        header = next(reader)
        rows.append(header)

        # Column indices
        year_idx = 2      # 3rd column (0-indexed)
        date_idx = 4      # 5th column (0-indexed)

        for row in reader:
            if len(row) > date_idx:
                year_value = row[year_idx]
                date_value = row[date_idx]

                # If year is 2024 or 2001, check if it's actually incorrect
                if year_value in ['2024', '2001']:
                    extracted_year = extract_year(date_value)

                    # If we found a different year in the date field, fix it
                    if extracted_year and extracted_year not in [2024, 2001]:
                        old_year = row[year_idx]
                        row[year_idx] = str(extracted_year)
                        fixed_count += 1
                        print(f"Fixed: {row[0][:50]:50} | {date_value:30} | {old_year} -> {extracted_year}")

            rows.append(row)

    # Write back to CSV
    with open(output_file, 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerows(rows)

    print(f"\n✓ Fixed {fixed_count} entries")
    print(f"✓ Output written to: {output_file}")

if __name__ == '__main__':
    import os

    # Use relative path from script location
    script_dir = os.path.dirname(os.path.abspath(__file__))
    input_file = os.path.join(script_dir, 'BritishAndAmericanNovels.csv')

    # Optional: create backup first
    if '--backup' in sys.argv:
        import shutil
        backup_file = input_file.replace('.csv', '_backup_2024fix.csv')
        shutil.copy2(input_file, backup_file)
        print(f"✓ Backup created: {backup_file}\n")

    fix_csv(input_file)
