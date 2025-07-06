import re
import inspect
from dateutil import parser as date_parser

from urllib.parse import urlparse

def print_object_members(obj):
    members = inspect.getmembers(obj)
    for name, member in members:
        print(name)

def extract_leaf(url):
    parsed_url = urlparse(url)
    path_components = parsed_url.path.split('/')
    return path_components[-1] if path_components[-1] else path_components[-2]    

# Function to extract the first contiguous four digits from a string
def extract_year(date_string):
    match = re.search(r'(?:^|\D)(\d{4})(?=.|$)', str(date_string))
    return int(match.group(1)) if match else None

def parse_date_fuzzy(date_string):
    try:
        match = re.search(r'\|(\d{4}-\d{2}-\d{2})\|')
        if match:
            date_string = match.group(1)
        parsed_date = date_parser.parse(date_string, fuzzy=True)
        year = parsed_date.year
        day_in_year = parsed_date.timetuple().tm_yday
        return year, day_in_year
    except Exception as e:
        print(f"Fuzzy parse exception for {date_string}")
        return None, None
    
def get_isolated_year(date_string):
    if date_string.isdigit() and 1500 <= int(date_string) <= 2100:
        return int(date_string), 183
    else:
        return None, None

def get_date(date_string):
    year, day_in_year = get_isolated_year(date_string)
    if (year):
        return year, day_in_year
    extracted_year = extract_year(date_string)
    year, day_in_year = parse_date_fuzzy(date_string)
    if year != extracted_year:
        year = extracted_year
        day_in_year = 183
    return year, day_in_year

def convert_date(date_str):
    # Helper function for converting century to range
    def century_to_range(century, era, part=''):
        start, end = (century - 1) * 100 + 1, century * 100
        if era == 'BC':
            start, end = -end, -(start - 1)
        if part == 'early':
            end = start + 49
        elif part == 'mid':
            start += 25
            end = start + 49
        elif part == 'late':
            start = end - 49
        return f"{start} - {end}"
    
    # Convert specific year mentions to ranges
    def year_to_range(year, era, offset=50):
        if era == 'BC':
            year = -year
        return f"{year - offset} - {year + offset - 1}"

    # Patterns to match different date formats
    century_pattern = re.compile(r'(\d+)(st|nd|rd|th) century (BC|AD)', re.IGNORECASE)
    part_century_pattern = re.compile(r'(early|mid|late) (\d+)(st|nd|rd|th) century (BC|AD)', re.IGNORECASE)
    by_after_pattern = re.compile(r'(by|after) (\d+)', re.IGNORECASE)
    year_bc_pattern = re.compile(r'(\d+) BC', re.IGNORECASE)
    single_year_pattern = re.compile(r'^-?\d+$')
    
    # Matching and converting based on patterns
    if century_match := century_pattern.match(date_str):
        century, era = int(century_match.group(1)), century_match.group(3)
        return century_to_range(century, era)
    elif part_century_match := part_century_pattern.match(date_str):
        part, century, era = part_century_match.group(1), int(part_century_match.group(2)), part_century_match.group(4)
        return century_to_range(century, era, part)
    elif by_after_match := by_after_pattern.match(date_str):
        prefix, year = by_after_match.group(1), int(by_after_match.group(2))
        if prefix.lower() == 'by':
            return f"{year - 100} - {year}"
        else: # 'after'
            return f"{year} - {year + 100}"
    elif year_bc_match := year_bc_pattern.match(date_str):
        year = int(year_bc_match.group(1))
        return year_to_range(year, 'BC')
    elif single_year_match := single_year_pattern.match(date_str):
        year = int(single_year_match.group(0))
        era = 'AD' if year >= 0 else 'BC'
        return year_to_range(abs(year), era)

    # Return the original string if no pattern matches
    return date_str
